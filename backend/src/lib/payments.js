const crypto = require("crypto");
const { PLANS, grant } = require("./access");
const { commissionFor } = require("./referrals");
const { bestDiscount, discountedPrice } = require("./promos");

const REUSE_MS = 45 * 60 * 1000; // незавершену оплату відкриваємо ту саму, щоб не заплатили двічі
const SWEEP_MS = 5 * 60 * 1000;
const SWEEP_MIN_AGE_MS = 10 * 60 * 1000;
const SWEEP_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const ABANDONED_MS = 2 * 60 * 60 * 1000; // сторінка оплати діє годину, далі платити вже нічого

const PLAN_NAMES = { DAY: "День", WEEK: "Тиждень", MONTH: "Місяць" };
const fmtDate = (d) => new Date(d).toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Kyiv" });

// Оплата доступу на сайті. provider: клієнт платіжного сервісу (lib/wayforpay.js).
function createPayments({ prisma, provider, mailer, frontendUrl, partnerNews }) {
  const base = frontendUrl.replace(/\/$/, "");
  const domain = new URL(base).hostname;

  // expected: ціна, яку людина бачила на сторінці. Якщо знижка тим часом зникла, повертаємо null, а не беремо більше.
  async function checkout(user, kind, expected, now = new Date()) {
    const plan = PLANS[kind];
    const discount = await bestDiscount(prisma, user.id, now);
    const amountUah = discount ? discountedPrice(plan.priceUah, discount.promo.percent) : plan.priceUah;
    if (expected !== undefined && expected !== amountUah) return null;
    const promoRedemptionId = discount ? discount.id : null;
    const open = await prisma.payment.findFirst({
      where: { userId: user.id, planKind: kind, status: "PENDING", amountUah, promoRedemptionId, pageUrl: { not: null }, createdAt: { gt: new Date(now.getTime() - REUSE_MS) } },
      orderBy: { createdAt: "desc" },
    });
    if (open) return open;

    const payment = await prisma.payment.create({
      data: { userId: user.id, type: "ONE_TIME", provider: "WAYFORPAY", amountUah, promoRedemptionId, planKind: kind, consentAt: now, orderReference: crypto.randomUUID() },
    });
    let pageUrl;
    try {
      pageUrl = await provider.createPage({
        orderReference: payment.orderReference, amount: amountUah, productName: `Event Space: ${plan.name.toLowerCase()}`,
        domain, email: user.email, returnUrl: `${base}/pay/${payment.id}`, serviceUrl: `${base}/api/payments/wayforpay/notice`,
      });
    } catch (e) {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
      throw e;
    }
    return prisma.payment.update({ where: { id: payment.id }, data: { pageUrl } });
  }

  async function sendReceipt(payment, sub) {
    if (!mailer?.sendPaymentReceipt) return;
    try {
      const user = await prisma.user.findUnique({ where: { id: payment.userId } });
      const note = payment.planKind === "DAY" ? "24 години почнуться, коли ви вперше запустите гру." : `Доступ діє до ${fmtDate(sub.endsAt)}.`;
      await mailer.sendPaymentReceipt(user.email, user.name || "друже", { plan: PLAN_NAMES[payment.planKind], amountUah: payment.amountUah, note });
    } catch (e) {
      console.error("Лист про оплату не надіслано:", e.message);
    }
  }

  async function markPaid(payment, raw) {
    const paid = await prisma.$transaction(async (tx) => {
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } }, // FAILED: після відмови покупець міг заплатити іншою карткою
        data: { status: "PAID", paidAt: new Date(), rawResponse: raw },
      });
      if (count === 0) return null;
      // Дві різні оплати однієї людини водночас: другий період має початися після першого.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${payment.userId} FOR UPDATE`;
      const created = await grant(tx, { userId: payment.userId, kind: payment.planKind, by: "WayForPay", payment });
      if (payment.promoRedemptionId) await tx.promoRedemption.updateMany({ where: { id: payment.promoRedemptionId, usedAt: null }, data: { usedAt: new Date() } });
      const commissionKop = await commissionFor(tx, payment);
      await tx.payment.update({ where: { id: payment.id }, data: { subscriptionId: created.id, commissionKop } });
      return { created, commissionKop };
    });
    if (!paid) return;
    await sendReceipt(payment, paid.created);
    if (paid.commissionKop) partnerNews?.purchased(payment, paid.commissionKop); // не чекаємо: Telegram не має гальмувати відповідь WayForPay
  }

  // Кошти повернуто: закриваємо саме той доступ, який відкрила ця оплата.
  async function markRefunded(payment, raw) {
    const commissionKop = await prisma.$transaction(async (tx) => {
      const { count } = await tx.payment.updateMany({ where: { id: payment.id, status: { not: "REFUNDED" } }, data: { status: "REFUNDED", rawResponse: raw } });
      if (count === 0) return null;
      const { subscriptionId, commissionKop: earned } = await tx.payment.findUnique({ where: { id: payment.id } });
      if (subscriptionId) await tx.subscription.update({ where: { id: subscriptionId }, data: { status: "CANCELED" } });
      await tx.auditLog.create({ data: { userId: payment.userId, action: "payment.refunded", metadata: { paymentId: payment.id, subscriptionId } } });
      return earned;
    });
    if (commissionKop) partnerNews?.refunded(payment, commissionKop);
  }

  // Застосовує стан оплати. Повідомлення можуть повторюватися й приходити не по порядку,
  // тому доступ відкриває лише той виклик, який сам перевів платіж у PAID.
  async function apply(result) {
    const payment = await prisma.payment.findUnique({ where: { orderReference: String(result.orderReference) } });
    if (!payment || !payment.planKind) return null;
    if (result.state === "success") {
      if (result.amount !== payment.amountUah || result.currency !== payment.currency) {
        console.error(`Оплата ${payment.id}: сума або валюта не збігається, доступ не відкрито`);
        return payment;
      }
      await markPaid(payment, result.raw);
    } else if (result.state === "failure") {
      await prisma.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED", rawResponse: result.raw } });
    } else if (result.state === "refunded") {
      await markRefunded(payment, result.raw);
    }
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  // Питає платіжний сервіс про стан незавершеної оплати.
  async function refresh(payment, now = new Date()) {
    if (payment.status !== "PENDING" || !payment.pageUrl) return payment;
    const result = await provider.getStatus(payment.orderReference);
    if (result) return (await apply(result)) || payment;
    if (now.getTime() - payment.createdAt.getTime() < ABANDONED_MS) return payment;
    await prisma.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED" } });
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  // Повідомлення може не дійти або затриматися, тож незавершені оплати перевіряємо й самі.
  async function sweep(now = new Date()) {
    const rows = await prisma.payment.findMany({
      where: { provider: "WAYFORPAY", status: "PENDING", pageUrl: { not: null }, createdAt: { lt: new Date(now.getTime() - SWEEP_MIN_AGE_MS), gt: new Date(now.getTime() - SWEEP_MAX_AGE_MS) } },
      orderBy: { createdAt: "asc" },
      take: 50,
    });
    for (const p of rows) {
      try { await refresh(p, now); } catch (e) { console.error(`Оплата ${p.id}: не вдалося перевірити стан:`, e.message); }
    }
  }

  function start() {
    if (!provider.enabled) return;
    const run = () => sweep().catch((e) => console.error("Перевірка оплат:", e.message));
    run();
    setInterval(run, SWEEP_MS).unref();
  }

  return { enabled: provider.enabled, parseNotice: provider.parseNotice, accept: provider.accept, checkout, apply, refresh, sweep, start };
}

module.exports = { createPayments };
