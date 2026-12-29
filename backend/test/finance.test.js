const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");

const SECRET = "x".repeat(40);
const date = (v) => new Date(v);

function fakePrisma() {
  let seq = 0;
  const olena = { id: "u2", name: "Олена", email: "olena@x.com", emailVerifiedAt: new Date(), status: "ACTIVE", referralLinkId: "link", subscriptions: [] };
  const db = {
    users: [{ id: "u1", email: "boss@x.com", emailVerifiedAt: new Date(), status: "ACTIVE" }, olena],
    rates: [{ id: "r0", fromDate: date("2026-01-01"), serviceBps: 100, taxBps: 600 }],
    entries: [], audit: [], payouts: [], payments: [],
  };
  const pay = (data) => db.payments.push({ id: `p${++seq}`, userId: "u2", user: olena, status: "PAID", planKind: "DAY", commissionKop: null, rawResponse: null, createdAt: data.paidAt, ...data });
  const remove = (key) => async ({ where }) => { const n = db[key].length; db[key] = db[key].filter((r) => r.id !== where.id); return { count: n - db[key].length }; };
  return {
    db, pay,
    user: { findUnique: async ({ where }) => db.users.find((u) => u.id === where.id) ?? null },
    payment: { findMany: async ({ where }) => db.payments.filter((p) => where.status.in.includes(p.status)) },
    referralPayout: { findMany: async () => db.payouts },
    auditLog: { create: async ({ data }) => db.audit.push(data) },
    financeEntry: {
      findMany: async () => db.entries,
      findUnique: async ({ where }) => db.entries.find((e) => e.id === where.id) ?? null,
      create: async ({ data }) => db.entries.push({ id: `e${++seq}`, createdAt: new Date(), ...data }),
      deleteMany: remove("entries"),
    },
    financeRate: {
      findMany: async () => [...db.rates].sort((a, b) => a.fromDate - b.fromDate),
      upsert: async ({ where, update, create }) => { const r = db.rates.find((x) => +x.fromDate === +where.fromDate); if (r) Object.assign(r, update); else db.rates.push({ id: `r${++seq}`, ...create }); },
      deleteMany: remove("rates"),
    },
  };
}

async function start(t) {
  const prisma = fakePrisma();
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "https://site.example", admins: ["boss@x.com"] });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  t.after(() => server.close());
  const call = async (path = "", { who = "u1", method = "GET", body } = {}) => {
    const res = await fetch(`http://localhost:${server.address().port}/api/admin/finance${path}`, {
      method, headers: { "content-type": "application/json", ...(who && { cookie: `funhost_token=${jwt.sign({ sub: who }, SECRET)}` }) }, body: body && JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  return { prisma, call };
}

test("Фінанси бачить лише адміністратор", async (t) => {
  const { call } = await start(t);
  assert.equal((await call("", { who: null })).status, 401);
  assert.equal((await call("", { who: "u2" })).status, 403);
  assert.equal((await call("/entries", { who: "u2", method: "POST", body: {} })).status, 403);
});

test("З оплати 550 грн віднімаємо 1 % сервісу і 6 % ФОП від повної суми, повернене не рахуємо", async (t) => {
  const { prisma, call } = await start(t);
  prisma.pay({ amountUah: 550, paidAt: date("2026-12-24T10:00:00Z"), rawResponse: { fee: 11 } });
  prisma.pay({ amountUah: 2380, paidAt: date("2026-12-25T10:00:00Z"), status: "REFUNDED" });
  const { total, clients } = (await call("?month=2026-12")).json;
  assert.equal(total.paidKop, 55000);
  assert.equal(total.serviceKop, 550);
  assert.equal(total.taxKop, 3300);
  assert.deepEqual([total.refundedCount, total.refundedKop], [1, 238000]);
  assert.deepEqual(total.reported, { count: 1, feeKop: 1100, oursKop: 550 });
  assert.deepEqual(clients.map((c) => [c.email, c.count, c.paidKop]), [["olena@x.com", 1, 55000]]);
});

test("Місяць визначається за київським часом", async (t) => {
  const { prisma, call } = await start(t);
  prisma.pay({ amountUah: 550, paidAt: date("2026-11-30T22:30:00Z") }); // у Києві вже 1 грудня
  assert.equal((await call("?month=2026-12")).json.total.paidCount, 1);
  assert.equal((await call("?month=2026-11")).json.total.paidCount, 0);
  assert.equal((await call()).json.total.paidCount, 1);
});

test("Нова ставка діє з указаної дати й не змінює попередніх оплат", async (t) => {
  const { prisma, call } = await start(t);
  prisma.pay({ amountUah: 1000, paidAt: date("2026-12-10T10:00:00Z") });
  prisma.pay({ amountUah: 1000, paidAt: date("2026-12-20T10:00:00Z") });
  const r = await call("/rates?month=2026-12", { method: "POST", body: { servicePercent: 1.75, taxPercent: 6, from: "2026-12-15" } });
  assert.equal(r.status, 201);
  assert.equal(r.json.total.serviceKop, 1000 + 1750);
  assert.equal((await call("/rates/r0", { method: "DELETE" })).status, 200);
  const last = prisma.db.rates[0].id;
  assert.equal((await call(`/rates/${last}`, { method: "DELETE" })).status, 400);
});

test("Доходи, витрати й виплати партнерам потрапляють у підсумок", async (t) => {
  const { prisma, call } = await start(t);
  prisma.pay({ amountUah: 1000, commissionKop: 15000, paidAt: date("2026-12-10T10:00:00Z") });
  prisma.db.payouts.push({ id: "a", linkId: "link", link: { name: "Іра" }, amountKop: 5000, planKind: null, createdAt: date("2026-12-26T10:00:00Z") });
  prisma.db.payouts.push({ id: "b", linkId: "link", link: { name: "Іра" }, amountKop: 2000, planKind: "DAY", createdAt: date("2026-12-26T10:00:00Z") });
  const add = (body) => call("/entries?month=2026-12", { method: "POST", body: { date: "2026-12-12", ...body } });
  await add({ kind: "INCOME", category: "transfer", title: "Переказ", amountUah: 100, taxed: true });
  await add({ kind: "INCOME", category: "cash", title: "Готівка", amountUah: 50 });
  const { total, ops, owedKop } = (await add({ kind: "EXPENSE", category: "ads", title: "Реклама", amountUah: 19.99, taxed: true })).json;
  assert.equal(total.incomeKop, 15000);
  assert.equal(total.incomeTaxKop, 600);
  assert.equal(total.expensesKop, 1999);
  assert.equal(total.payoutsKop, 5000); // відсоток, узятий доступом, грошей не забирає
  assert.equal(owedKop, 8000);
  const expense = ops.find((o) => o.type === "expense");
  assert.equal(expense.taxKop, 0);
  assert.equal((await call(`/entries/${expense.id}`, { method: "DELETE" })).json.total.expensesKop, 0);
  assert.equal((await call(`/entries/${expense.id}`, { method: "DELETE" })).status, 404);
});

test("Неправильні дані не зберігаються", async (t) => {
  const { prisma, call } = await start(t);
  const good = { kind: "EXPENSE", category: "ads", title: "Реклама", amountUah: 10, date: "2026-12-12" };
  for (const bad of [{ amountUah: 0 }, { amountUah: -5 }, { category: "cash" }, { category: "constructor" }, { date: "2026-02-31" }, { title: " " }, { kind: "X" }]) {
    assert.equal((await call("/entries", { method: "POST", body: { ...good, ...bad } })).status, 400, JSON.stringify(bad));
  }
  assert.equal(prisma.db.entries.length, 0);
  assert.equal((await call("/rates", { method: "POST", body: { servicePercent: 101, taxPercent: 6, from: "2026-12-01" } })).status, 400);
});
