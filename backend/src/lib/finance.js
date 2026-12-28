// Фінанси для адмінки: оплати на сайті, комісія платіжного сервісу, податок ФОП, інші доходи й витрати.
// Усі суми в копійках, усі дати календарні (рррр-мм-дд) за київським часом.
const { summarize } = require("./access");

const CATEGORIES = {
  INCOME: { transfer: "Переказ на картку", cash: "Готівка", other: "Інше" },
  EXPENSE: { hosting: "Хостинг і сервіси", ads: "Реклама", team: "Оплата людям", fees: "ЄСВ та інші збори", gear: "Обладнання", other: "Інше" },
};

const kyiv = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" });
const kyivDay = (date) => kyiv.format(date);
const dbDay = (date) => date.toISOString().slice(0, 10); // колонки DATE приходять опівночі за UTC
const share = (kop, bps) => Math.round((kop * bps) / 10000);
const sum = (rows, key) => rows.reduce((total, r) => total + r[key], 0);

// Ставка, що діяла цього дня. Для давніших за перший запис днів беремо найпершу.
function rateOn(rates, day) {
  let found = rates[0];
  for (const r of rates) if (r.from <= day) found = r;
  return found;
}

// Комісія, яку WayForPay сам указав у повідомленні про оплату. null: не вказав.
function reportedFee(raw) {
  const fee = Number(raw?.fee);
  return fee > 0 ? Math.round(fee * 100) : null;
}

function paymentOp(p, rates) {
  const day = kyivDay(p.paidAt || p.createdAt), rate = rateOn(rates, day), grossKop = p.amountUah * 100;
  const refunded = p.status === "REFUNDED";
  return {
    id: p.id, type: refunded ? "refunded" : "payment", day, at: p.paidAt || p.createdAt, plan: p.planKind,
    who: p.user.name || p.user.email, email: p.user.email,
    // Податок рахуємо з повної оплати: комісія сервісу доходу ФОП не зменшує.
    grossKop, serviceKop: refunded ? 0 : share(grossKop, rate.serviceBps), taxKop: refunded ? 0 : share(grossKop, rate.taxBps),
    reportedKop: refunded ? null : reportedFee(p.rawResponse),
  };
}

function entryOp(e, rates) {
  const day = dbDay(e.date), income = e.kind === "INCOME";
  return {
    id: e.id, type: income ? "income" : "expense", day, at: e.createdAt, title: e.title, category: CATEGORIES[e.kind][e.category] || e.category,
    grossKop: e.amountKop, serviceKop: 0, taxKop: income && e.taxed ? share(e.amountKop, rateOn(rates, day).taxBps) : 0,
  };
}

const payoutOp = (p) => ({ id: p.id, type: "payout", day: kyivDay(p.createdAt), at: p.createdAt, title: p.link.name, grossKop: p.amountKop, serviceKop: 0, taxKop: 0 });

// Підсумок набору операцій. Відрахування окремими числами: сторінка дозволяє вмикати й вимикати кожне.
function total(ops) {
  const of = (type) => ops.filter((o) => o.type === type);
  const paid = of("payment"), income = of("income"), refunded = of("refunded"), reported = paid.filter((o) => o.reportedKop !== null);
  return {
    paidKop: sum(paid, "grossKop"), paidCount: paid.length, serviceKop: sum(paid, "serviceKop"), taxKop: sum(paid, "taxKop"),
    incomeKop: sum(income, "grossKop"), incomeTaxKop: sum(income, "taxKop"),
    payoutsKop: sum(of("payout"), "grossKop"), expensesKop: sum(of("expense"), "grossKop"),
    refundedKop: sum(refunded, "grossKop"), refundedCount: refunded.length,
    reported: { count: reported.length, feeKop: sum(reported, "reportedKop"), oursKop: sum(reported, "serviceKop") },
  };
}

// Скільки ще треба віддати партнерам: нараховане мінус виплачене, окремо для кожного.
function owedToPartners(payments, payouts) {
  const debts = new Map();
  const add = (id, kop) => debts.set(id, (debts.get(id) || 0) + kop);
  for (const p of payments) if (p.status === "PAID" && p.commissionKop && p.user.referralLinkId) add(p.user.referralLinkId, p.commissionKop);
  for (const p of payouts) add(p.linkId, -p.amountKop);
  return [...debts.values()].reduce((all, kop) => all + Math.max(0, kop), 0);
}

function clientsOf(payments, now) {
  const clients = new Map();
  for (const p of payments) {
    if (p.status !== "PAID") continue;
    const c = clients.get(p.userId) || { id: p.userId, name: p.user.name, email: p.user.email, count: 0, paidKop: 0, lastAt: null, lastPlan: null, subs: p.user.subscriptions };
    c.count++; c.paidKop += p.amountUah * 100;
    const at = p.paidAt || p.createdAt;
    if (!c.lastAt || at > c.lastAt) { c.lastAt = at; c.lastPlan = p.planKind; }
    clients.set(p.userId, c);
  }
  return [...clients.values()].map(({ subs, ...c }) => {
    const access = summarize(subs, now);
    const ended = subs.filter((s) => s.status !== "CANCELED" && s.endsAt && s.endsAt <= now).map((s) => s.endsAt).sort((a, b) => b - a)[0] || null;
    return { ...c, access: { active: access.active, until: access.until, waiting: access.pendingDayPasses > 0, ended: access.active ? null : ended } };
  }).sort((a, b) => b.paidKop - a.paidKop || b.lastAt - a.lastAt);
}

async function listRates(prisma) {
  const rows = await prisma.financeRate.findMany({ orderBy: { fromDate: "asc" } });
  return rows.map((r) => ({ id: r.id, from: dbDay(r.fromDate), serviceBps: r.serviceBps, taxBps: r.taxBps }));
}

// month: «рррр-мм» або null (увесь час).
async function collectFinance(prisma, month, now = new Date()) {
  const [rates, payments, entries, payouts] = await Promise.all([
    listRates(prisma),
    prisma.payment.findMany({
      where: { status: { in: ["PAID", "REFUNDED"] } },
      select: {
        id: true, userId: true, status: true, amountUah: true, planKind: true, commissionKop: true, rawResponse: true, paidAt: true, createdAt: true,
        user: { select: { name: true, email: true, referralLinkId: true, subscriptions: { include: { plan: true }, orderBy: { createdAt: "asc" } } } },
      },
    }),
    prisma.financeEntry.findMany({}),
    prisma.referralPayout.findMany({ include: { link: { select: { name: true } } } }),
  ]);
  const cash = payouts.filter((p) => !p.planKind); // відсоток, узятий доступом, грошей не забирає
  const all = [...payments.map((p) => paymentOp(p, rates)), ...entries.map((e) => entryOp(e, rates)), ...cash.map(payoutOp)]
    .sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1));
  const today = kyivDay(now);
  const months = [...new Set([today.slice(0, 7), ...all.map((o) => o.day.slice(0, 7))])].sort().reverse();
  const ops = month ? all.filter((o) => o.day.startsWith(month)) : all;
  return {
    today, months, rates, categories: CATEGORIES, ops,
    current: rateOn(rates, today),
    total: total(ops),
    byMonth: months.map((m) => ({ month: m, ...total(all.filter((o) => o.day.startsWith(m))) })),
    owedKop: owedToPartners(payments, payouts),
    clients: clientsOf(payments, now),
  };
}

module.exports = { CATEGORIES, collectFinance, listRates, kyivDay };
