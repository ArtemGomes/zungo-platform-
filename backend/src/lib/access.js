// Доступ до запуску ігор: «день» (відлік від першого запуску), «тиждень» і «місяць». Річний тариф прибрано 23.12.2026, видані раніше роки діють до свого кінця.
// Зберігається в таблицях Plan і Subscription; видає доступ адміністратор вручну або оплата на сайті (lib/payments.js).
const DAY_MS = 24 * 60 * 60 * 1000;
const DEMO_MS = 5 * 60 * 1000; // безкоштовне демо: одноразово, 5 хвилин

const PLANS = {
  DAY: { code: "day", name: "Доступ на день", interval: "DAY", priceUah: 350 },
  WEEK: { code: "week", name: "Доступ на тиждень", interval: "WEEK", priceUah: 1180 },
  MONTH: { code: "month", name: "Доступ на місяць", interval: "MONTH", priceUah: 2380 },
};

function addPeriod(date, kind) {
  const d = new Date(date);
  if (kind === "WEEK") d.setUTCDate(d.getUTCDate() + 7);
  else if (kind === "MONTH") d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

function adminEmails(raw = process.env.ADMIN_EMAILS) {
  return String(raw || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

function isAdmin(user, list) {
  return Boolean(user && user.emailVerifiedAt && list.includes(String(user.email).toLowerCase()));
}

async function listSubscriptions(prisma, userId) {
  return prisma.subscription.findMany({ where: { userId }, include: { plan: true }, orderBy: { createdAt: "asc" } });
}

function summarize(subs, now = new Date()) {
  const active = subs.filter((s) => s.status === "ACTIVE" && s.endsAt && s.endsAt > now && (!s.startsAt || s.startsAt <= now));
  const pendingDays = subs.filter((s) => s.status === "PENDING" && s.plan?.interval === "DAY");
  let until = active.reduce((max, s) => (!max || s.endsAt > max ? s.endsAt : max), null);
  // Продовження починається рівно в кінці поточного періоду, тож справжній кінець — у кінці ланцюжка.
  for (let next = until; next;) {
    until = next;
    next = subs.find((s) => s.status === "ACTIVE" && s.startsAt && s.endsAt && s.startsAt <= until && s.endsAt > until)?.endsAt;
  }
  return { active: active.length > 0, until, pendingDayPasses: pendingDays.length };
}

async function getAccess(prisma, userId, now = new Date()) {
  return summarize(await listSubscriptions(prisma, userId), now);
}

// Чи має людина оплачений доступ зараз (зокрема ще не початий «день»). Нічого не активує.
async function hasPaidAccess(prisma, user, admins = [], now = new Date()) {
  if (isAdmin(user, admins)) return true;
  const a = await getAccess(prisma, user.id, now);
  return a.active || a.pendingDayPasses > 0;
}

// Перевірка при запуску гри. Якщо активного доступу немає, але є невикористаний «день», він активується зараз.
async function ensureHostAccess(prisma, userId, now = new Date()) {
  const subs = await listSubscriptions(prisma, userId);
  if (summarize(subs, now).active) return true;
  const pending = subs.find((s) => s.status === "PENDING" && s.plan?.interval === "DAY");
  if (!pending) return false;
  const res = await prisma.subscription.updateMany({
    where: { id: pending.id, status: "PENDING" },
    data: { status: "ACTIVE", startsAt: now, endsAt: new Date(now.getTime() + DAY_MS) },
  });
  if (res.count === 0) return summarize(await listSubscriptions(prisma, userId), now).active;
  await prisma.auditLog.create({ data: { userId, action: "access.day_started", metadata: { subscriptionId: pending.id } } });
  return true;
}

// Демо: один раз на акаунт. Повторне підключення в межах 5 хвилин (оновлення сторінки) дозволене.
async function getDemo(prisma, userId, now = new Date()) {
  const t = await prisma.trialUsage.findUnique({ where: { userId } });
  if (!t) return { available: true, active: false, until: null };
  const until = new Date(t.claimedAt.getTime() + DEMO_MS);
  return { available: false, active: until > now, until };
}

// Повертає кінець демо (Date) або null, якщо демо недоступне.
async function claimDemo(prisma, userId, now = new Date()) {
  const demo = await getDemo(prisma, userId, now);
  if (demo.active) return demo.until;
  if (!demo.available) return null;
  try {
    await prisma.trialUsage.create({ data: { userId, claimedAt: now } });
  } catch {
    return null; // одночасний запит уже забрав демо
  }
  await prisma.auditLog.create({ data: { userId, action: "access.demo_started", metadata: {} } });
  return new Date(now.getTime() + DEMO_MS);
}

// Ціну на момент видачі зберігаємо в журналі, щоб історія покупок не змінювалася разом із тарифами.
// payment: { id, amountUah }, якщо доступ куплено на сайті. promo: промокод, за яким доступ безкоштовний.
async function grant(prisma, { userId, kind, by, payment, promo }, now = new Date()) {
  const def = PLANS[kind];
  if (!def) throw new Error("Невідомий тип доступу");
  const plan = await prisma.plan.upsert({
    where: { code: def.code },
    update: { name: def.name, priceUah: def.priceUah },
    create: { code: def.code, name: def.name, interval: def.interval, priceUah: def.priceUah },
  });
  let data;
  if (kind === "DAY") {
    data = { userId, planId: plan.id, status: "PENDING" };
  } else {
    // Новий період починається після всіх оплачених, зокрема тих, що ще не почалися: інакше третя покупка наклалася б на другу.
    const paid = (await listSubscriptions(prisma, userId)).filter((s) => s.status === "ACTIVE" && s.endsAt);
    const startsAt = paid.reduce((last, s) => (s.endsAt > last ? s.endsAt : last), now);
    data = { userId, planId: plan.id, status: "ACTIVE", startsAt, endsAt: addPeriod(startsAt, kind) };
  }
  const sub = await prisma.subscription.create({ data });
  await prisma.auditLog.create({ data: { userId, action: "admin.grant", metadata: { kind, by, subscriptionId: sub.id, amountUah: promo ? 0 : payment ? payment.amountUah : def.priceUah, ...(payment && { paymentId: payment.id }), ...(promo && { promo }) } } });
  return sub;
}

async function revoke(prisma, { subscriptionId, by }) {
  const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
  if (!sub) return null;
  const updated = await prisma.subscription.update({ where: { id: subscriptionId }, data: { status: "CANCELED" } });
  await prisma.auditLog.create({ data: { userId: sub.userId, action: "admin.revoke", metadata: { by, subscriptionId } } });
  return updated;
}

module.exports = { DEMO_MS, getDemo, claimDemo, PLANS, adminEmails, isAdmin, getAccess, hasPaidAccess, ensureHostAccess, grant, revoke, summarize, listSubscriptions };
