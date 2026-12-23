const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { getAccess } = require("../src/lib/access");
const { normalizeCode, endOfKyivDay, discountedPrice } = require("../src/lib/promos");

const SECRET = "x".repeat(40);
const DAY_MS = 24 * 60 * 60 * 1000;

// Підробна база: лише те, чого торкаються промокоди, реєстрація та оплата.
function fakePrisma() {
  let seq = 0;
  const db = { users: [], tokens: [], plans: [], subs: [], payments: [], audit: [], promos: [], redemptions: [], links: [] };
  const ok = (v, c) => {
    if (c === null || typeof c !== "object" || c instanceof Date) return v === c;
    if ("in" in c) return c.in.includes(v);
    if ("not" in c) return v !== c.not;
    if ("gt" in c) return v > c.gt;
    return true;
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, c]) => ok(row[k] ?? null, c));
  const table = (rows, prefix, defaults = {}) => ({
    findUnique: async ({ where }) => { const r = rows.find((x) => match(x, where)); return r ? { ...r } : null; },
    findFirst: async ({ where }) => { const r = rows.filter((x) => match(x, where)).at(-1); return r ? { ...r } : null; },
    findMany: async ({ where } = {}) => rows.filter((x) => match(x, where)).map((x) => ({ ...x, plan: db.plans.find((p) => p.id === x.planId) })),
    count: async ({ where }) => rows.filter((x) => match(x, where)).length,
    create: async ({ data }) => { const r = { id: `${prefix}${++seq}`, createdAt: new Date(), ...defaults, ...data }; rows.push(r); return { ...r }; },
    update: async ({ where, data }) => ({ ...Object.assign(rows.find((x) => match(x, where)), data) }),
    updateMany: async ({ where, data }) => { const hit = rows.filter((x) => match(x, where)); hit.forEach((x) => Object.assign(x, data)); return { count: hit.length }; },
  });
  const promoCode = table(db.promos, "c", { isActive: true });
  const redemption = table(db.redemptions, "r");
  const prisma = {
    db,
    user: table(db.users, "u", { status: "ACTIVE", emailVerifiedAt: null }),
    emailToken: table(db.tokens, "t", { usedAt: null }),
    subscription: table(db.subs, "s"),
    payment: table(db.payments, "pay", { status: "PENDING", currency: "UAH", pageUrl: null }),
    referralLink: table(db.links, "l"),
    auditLog: table(db.audit, "a"),
    trialUsage: { findUnique: async () => null },
    plan: { upsert: async ({ where, create }) => db.plans.find((p) => p.code === where.code) ?? (db.plans.push({ id: `p${++seq}`, ...create }), db.plans.at(-1)) },
    promoCode: {
      ...promoCode,
      create: async (args) => { if (db.promos.some((p) => p.code === args.data.code)) throw Object.assign(new Error("unique"), { code: "P2002" }); return promoCode.create(args); },
      findMany: async () => db.promos.map((p) => ({ ...p, redemptions: db.redemptions.filter((r) => r.promoId === p.id).map((r) => ({ ...r, user: db.users.find((u) => u.id === r.userId) })) })),
    },
    promoRedemption: {
      ...redemption,
      findUnique: async ({ where }) => db.redemptions.find((r) => match(r, where.promoId_userId)) ?? null,
      findMany: async ({ where: { promo: p, ...where } }) => db.redemptions.filter((r) => match(r, where)).map((r) => ({ ...r, promo: db.promos.find((x) => x.id === r.promoId) }))
        .filter((r) => r.promo.kind === p.kind && r.promo.isActive === p.isActive && (!r.promo.expiresAt || r.promo.expiresAt > p.OR[1].expiresAt.gt)),
    },
    $queryRaw: async () => [],
    $transaction: async (fn) => fn(prisma),
  };
  return prisma;
}

async function start() {
  const prisma = fakePrisma();
  const orders = [], mails = [];
  const boss = await prisma.user.create({ data: { email: "boss@x.com", name: "Бос", emailVerifiedAt: new Date() } });
  const host = await prisma.user.create({ data: { email: "host@x.com", name: "Олена", emailVerifiedAt: new Date() } });
  // Платіжний сервіс без мережі: стан оплати тест передає сам.
  const wayforpay = { enabled: true, createPage: async (order) => `https://pay.example/${orders.push(order)}`, getStatus: async () => null, parseNotice: () => null, accept: () => ({}) };
  const app = createApp({ prisma, mailer: { sendVerification: async (to, name, token) => mails.push(token), sendPasswordReset: async (to, name, token) => mails.push(token) }, jwtSecret: SECRET, frontendUrl: "https://site.example", admins: ["boss@x.com"], wayforpay });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const call = async (path, who, body, method = body ? "POST" : "GET") => {
    const res = await fetch(`http://localhost:${server.address().port}/api${path}`, { method, headers: { "content-type": "application/json", ...(who && { cookie: `funhost_token=${jwt.sign({ sub: who.id }, SECRET)}` }) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const make = (body) => call("/admin/promos", boss, body);
  const redeem = (who, code) => call("/auth/promo", who, { code });
  const checkout = (who, kind, extra) => call("/payments/checkout", who, { kind, consent: true, ...extra });
  const report = (n, state) => app.locals.payments.apply({ orderReference: orders[n - 1].orderReference, state, amount: orders[n - 1].amount, currency: "UAH", raw: {} });
  return { prisma, db: prisma.db, boss, host, orders, mails, call, make, redeem, checkout, report, close: () => server.close() };
}
const run = (name, fn) => test(name, async () => { const s = await start(); try { await fn(s); } finally { s.close(); } });

test("codes survive spaces, case and Cyrillic lookalikes; dates end with the Kyiv day; prices are whole hryvnias", () => {
  assert.equal(normalizeCode("  ny-2027 "), "NY-2027");
  assert.equal(normalizeCode("НОСТ"), "HOCT", "українська розкладка");
  for (const bad of ["", "ab", "ЖУК", "A".repeat(31), null]) assert.equal(normalizeCode(bad), null);
  assert.equal(endOfKyivDay("2027-01-10").toISOString(), "2027-01-10T21:59:59.999Z");
  assert.equal(endOfKyivDay("2027-07-10").toISOString(), "2027-07-10T20:59:59.999Z");
  assert.equal(endOfKyivDay("2027-02-31"), null);
  assert.deepEqual([discountedPrice(350, 15), discountedPrice(2380, 20), discountedPrice(350, 99)], [298, 1904, 4]);
});

run("only an admin manages codes", async ({ db, boss, host, call, make }) => {
  for (const [method, path] of [["GET", ""], ["POST", ""], ["PATCH", "/c1"]]) {
    const body = method === "GET" ? undefined : { kind: "ACCESS", planKind: "DAY" };
    assert.equal((await call(`/admin/promos${path}`, null, body, method)).status, 401);
    assert.equal((await call(`/admin/promos${path}`, host, body, method)).status, 403);
  }
  assert.equal(db.promos.length, 0);
  for (const bad of [{}, { kind: "ACCESS" }, { kind: "ACCESS", planKind: "YEAR" }, { kind: "DISCOUNT", percent: 100 }, { kind: "DISCOUNT", percent: 0 }, { kind: "ACCESS", planKind: "DAY", code: "Ж!" },
    { kind: "ACCESS", planKind: "DAY", maxUses: 0 }, { kind: "ACCESS", planKind: "DAY", lastDay: "2020-01-01" }, { kind: "ACCESS", planKind: "DAY", lastDay: "2027-02-31" }]) assert.equal((await make(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await make({ kind: "ACCESS", planKind: "DAY", code: "gift" })).json.created, "GIFT");
  assert.equal((await make({ kind: "DISCOUNT", percent: 10, code: "GIFT" })).status, 409);
  assert.match((await make({ kind: "DISCOUNT", percent: 10 })).json.created, /^[A-Z2-9]{8}$/, "порожній код підбираємо самі");
  assert.equal((await call("/admin/promos/nope", boss, { isActive: false }, "PATCH")).status, 404);
});

run("a free code opens the plan once per account, up to the limit, and is not counted as money", async ({ prisma, db, boss, host, call, make, redeem }) => {
  await make({ kind: "ACCESS", planKind: "WEEK", code: "WEEK1", maxUses: 1 });
  assert.equal((await redeem(null, "WEEK1")).status, 401);
  assert.equal((await redeem(host, "NOPE")).json.error, "Такого промокоду немає");
  const done = await redeem(host, "week1");
  assert.equal(done.status, 201);
  assert.match(done.json.message, /«Тиждень» безкоштовно/);
  assert.equal(done.json.user.access.active, true);
  assert.equal((await redeem(host, "WEEK1")).json.error, "Ви вже активували цей промокод");
  assert.match((await redeem(boss, "WEEK1")).json.error, /максимальну кількість/);
  assert.equal(db.subs.length, 1);
  assert.ok((await getAccess(prisma, host.id)).until - Date.now() <= 7 * DAY_MS);
  assert.deepEqual((await call("/auth/purchases", host)).json.purchases.map((p) => [p.name, p.priceUah, p.promo]), [["Тиждень", 0, "WEEK1"]]);
  const [promo] = (await call("/admin/promos", boss)).json.promos;
  assert.deepEqual([promo.people.length, promo.people[0].email, Boolean(promo.people[0].usedAt)], [1, "host@x.com", true]);
});

run("a switched-off or expired code stops working, saved discounts included", async ({ db, boss, host, call, make, redeem }) => {
  await make({ kind: "DISCOUNT", percent: 30, code: "SALE30" });
  assert.equal((await redeem(host, "SALE30")).json.user.discount.percent, 30);
  await call(`/admin/promos/${db.promos[0].id}`, boss, { isActive: false }, "PATCH");
  assert.equal((await call("/auth/me", host)).json.user.discount, null);
  assert.equal((await redeem(boss, "SALE30")).json.error, "Цей промокод вимкнено");
  await call(`/admin/promos/${db.promos[0].id}`, boss, { isActive: true }, "PATCH");
  assert.equal((await call("/auth/me", host)).json.user.discount.percent, 30);
  db.promos[0].expiresAt = new Date(Date.now() - 1);
  assert.equal((await call("/auth/me", host)).json.user.discount, null);
  assert.match((await redeem(boss, "SALE30")).json.error, /закінчився/);
});

run("a discount lowers one payment; the partner's share comes from the paid sum", async ({ db, host, orders, call, make, redeem, checkout, report }) => {
  const link = { id: "l1", percent: 10 };
  db.links.push(link);
  db.users.find((u) => u.id === host.id).referralLinkId = link.id;
  await make({ kind: "DISCOUNT", percent: 10, code: "TEN" });
  await make({ kind: "DISCOUNT", percent: 20, code: "TWENTY" });

  await checkout(host, "MONTH");
  await redeem(host, "TEN");
  assert.equal((await redeem(host, "TWENTY")).json.user.discount.prices.MONTH, 1904, "діє більша знижка");
  assert.equal((await checkout(host, "MONTH", { amountUah: 2380 })).json.code, "PRICE_CHANGED");
  await checkout(host, "MONTH", { amountUah: 1904 });
  await checkout(host, "MONTH");
  assert.deepEqual(orders.map((o) => o.amount), [2380, 1904], "незавершену оплату без знижки не повторюємо, зі знижкою відкриваємо ту саму");

  await report(2, "failure");
  assert.equal((await call("/auth/me", host)).json.user.discount.code, "TWENTY", "невдала оплата знижку не витрачає");
  await report(2, "success");
  await report(2, "success");
  assert.equal(db.subs.length, 1);
  assert.equal(db.payments[1].commissionKop, 1904 * 10);
  assert.equal((await call("/auth/purchases", host)).json.purchases[0].priceUah, 1904);
  assert.equal((await call("/auth/me", host)).json.user.discount.code, "TEN", "лишається друга знижка");
  await report(2, "refunded");
  assert.equal((await call("/auth/me", host)).json.user.discount.code, "TEN", "повернення коштів знижку не відновлює");
});

run("a code from the sign-up form works after the e-mail is confirmed, on any device", async ({ db, mails, call, make }) => {
  await make({ kind: "ACCESS", planKind: "DAY", code: "HELLO", maxUses: 1 });
  const signUp = (email, promo) => call("/auth/register", null, { name: "Марія", email, password: "supersecret1", promo });
  const wrong = await signUp("a@x.com", "HELO");
  assert.deepEqual([wrong.status, wrong.json.code], [400, "PROMO"]);
  assert.equal((await signUp("host@x.com", "HELO")).status, 400, "відповідь не видає, чи є такий акаунт");
  assert.equal(db.users.length, 2);
  assert.equal((await signUp("empty@x.com", "")).status, 201);

  await signUp("a@x.com", "hello");
  await signUp("b@x.com", "hello");
  assert.equal(db.redemptions.length, 0, "без підтвердження пошти ліміт не витрачається");
  assert.match((await call("/auth/verify-email", null, { token: mails[1] })).json.message, /Промокод HELLO активовано/);
  assert.equal(db.subs.length, 1);
  const late = await call("/auth/verify-email", null, { token: mails[2] });
  assert.equal(late.status, 200, "пошту підтверджено, навіть якщо код уже вичерпано");
  assert.match(late.json.message, /не спрацював.*максимальну кількість/);
  assert.equal(db.subs.length, 1);
});
