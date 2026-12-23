const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { createWayForPay } = require("../src/lib/wayforpay");
const { getAccess } = require("../src/lib/access");

const SECRET = "x".repeat(40);

// Мінімальна підробна база: лише те, чого торкається оплата.
function fakePrisma() {
  let seq = 0;
  const db = { users: [], plans: [], subs: [], payments: [], audit: [] };
  const ok = (v, c) => {
    if (c === null || typeof c !== "object" || c instanceof Date) return v === c;
    if ("in" in c && !c.in.includes(v)) return false;
    if ("not" in c && v === c.not) return false;
    if ("gt" in c && !(v > c.gt)) return false;
    if ("lt" in c && !(v < c.lt)) return false;
    return true;
  };
  const match = (row, where = {}) => Object.entries(where).every(([k, c]) => ok(row[k] ?? null, c));
  const table = (rows, prefix, defaults = {}) => ({
    findUnique: async ({ where }) => { const r = rows.find((x) => match(x, where)); return r ? { ...r } : null; },
    findFirst: async ({ where }) => { const r = rows.filter((x) => match(x, where)).at(-1); return r ? { ...r } : null; },
    findMany: async ({ where }) => rows.filter((x) => match(x, where)).map((x) => ({ ...x, plan: db.plans.find((p) => p.id === x.planId) })),
    create: async ({ data }) => { const r = { id: `${prefix}${++seq}`, createdAt: new Date(), ...defaults, ...data }; rows.push(r); return { ...r }; },
    update: async ({ where, data }) => ({ ...Object.assign(rows.find((x) => match(x, where)), data) }),
    updateMany: async ({ where, data }) => { const hit = rows.filter((x) => match(x, where)); hit.forEach((x) => Object.assign(x, data)); return { count: hit.length }; },
  });
  const prisma = {
    db,
    user: table(db.users, "u"),
    subscription: table(db.subs, "s"),
    payment: table(db.payments, "pay", { status: "PENDING", currency: "UAH", pageUrl: null, subscriptionId: null }),
    plan: { upsert: async ({ where, create }) => db.plans.find((p) => p.code === where.code) ?? (db.plans.push({ id: `p${++seq}`, ...create }), db.plans.at(-1)) },
    promoRedemption: { findMany: async () => [] },
    trialUsage: { findUnique: async () => null },
    auditLog: { create: async ({ data }) => { db.audit.push({ id: `a${++seq}`, createdAt: new Date(), ...data }); }, findMany: async ({ where }) => db.audit.filter((a) => match(a, where)) },
    $queryRaw: async () => [],
    $transaction: async (fn) => fn(prisma),
  };
  return prisma;
}

const KEY = "test-key";
const md5 = (...v) => crypto.createHmac("md5", KEY).update(v.join(";")).digest("hex");

// Підробний WayForPay: перевіряє підписи запитів і підписує свої повідомлення.
async function fakeWayForPay() {
  const w = { forms: [], orders: new Map(), down: false };
  const server = http.createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    const send = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (w.down) return send(500, {});
    if (req.url === "/pay?behavior=offline") {
      const f = Object.fromEntries(new URLSearchParams(raw));
      const ok = f.merchantSignature === md5(f.merchantAccount, f.merchantDomainName, f.orderReference, f.orderDate, f.amount, f.currency, f["productName[]"], f["productCount[]"], f["productPrice[]"]);
      if (!ok) return send(200, { reasonCode: 1113, reason: "Invalid signature" });
      w.forms.push(f);
      return send(200, { url: `https://pay.example/${w.forms.length}` });
    }
    const q = JSON.parse(raw);
    if (q.transactionType !== "CHECK_STATUS" || q.merchantSignature !== md5(q.merchantAccount, q.orderReference)) return send(200, { reasonCode: 1113, reason: "Invalid signature" });
    send(200, w.orders.get(q.orderReference) ?? { reasonCode: 1127, reason: "Order Not Found" });
  });
  await new Promise((r) => server.listen(0, r));
  w.url = `http://localhost:${server.address().port}`;
  // Стан n-го замовлення таким, як його надсилає WayForPay.
  w.notice = (n, transactionStatus, extra = {}) => {
    const d = { merchantAccount: "shop", orderReference: w.forms[n - 1].orderReference, amount: Number(w.forms[n - 1].amount), currency: "UAH", authCode: "541963", cardPan: "41****8217", transactionStatus, reason: "Ok", reasonCode: 1100, ...extra };
    d.merchantSignature = md5(d.merchantAccount, d.orderReference, d.amount, d.currency, d.authCode, d.cardPan, d.transactionStatus, d.reasonCode);
    return d;
  };
  w.close = () => server.close();
  return w;
}

async function start(opts = {}) {
  const prisma = fakePrisma(); const wfp = await fakeWayForPay(); const mails = [];
  const user = await prisma.user.create({ data: { id: "u1", email: "client@x.com", name: "Олена", status: "ACTIVE", emailVerifiedAt: new Date() } });
  const other = await prisma.user.create({ data: { id: "u2", email: "other@x.com", name: "Інший", status: "ACTIVE", emailVerifiedAt: new Date() } });
  const app = createApp({ prisma, mailer: { sendPaymentReceipt: async (to, name, data) => mails.push({ to, ...data }) }, jwtSecret: SECRET, frontendUrl: "https://site.example",
    admins: ["other@x.com"], wayforpay: createWayForPay({ account: opts.account ?? "shop", secret: KEY, payUrl: `${wfp.url}/pay`, apiUrl: `${wfp.url}/api` }), paymentsAdminOnly: opts.adminOnly });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const root = `http://localhost:${server.address().port}`;
  const call = async (path, who, body) => {
    const res = await fetch(`${root}/api${path}`, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(who && { cookie: `funhost_token=${jwt.sign({ sub: who.id }, SECRET)}` }) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const buy = async (kind, who = user) => (await call("/payments/checkout", who, { kind, consent: true })).json;
  const send = async (body) => {
    const res = await fetch(`${root}/api/payments/wayforpay/notice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const hook = (n, status, extra) => send(wfp.notice(n, status, extra));
  return { prisma, wfp, mails, user, other, app, root, call, buy, hook, send, close: () => { server.close(); wfp.close(); } };
}

const run = (name, opts, fn) => test(name, async () => { const s = await start(opts); try { await fn(s); } finally { s.close(); } });

run("a paid order opens the plan exactly once even when the message repeats", {}, async ({ prisma, wfp, mails, user, call, buy, hook }) => {
  const p = await buy("MONTH");
  assert.equal(p.pageUrl, "https://pay.example/1");
  const form = wfp.forms[0];
  assert.deepEqual([form.amount, form.merchantDomainName, form.returnUrl, form.serviceUrl], ["2380", "site.example", `https://site.example/pay/${p.id}`, "https://site.example/api/payments/wayforpay/notice"]);
  assert.equal((await getAccess(prisma, "u1")).active, false, "no access before payment");

  await hook(1, "InProcessing");
  assert.equal(prisma.db.subs.length, 0);
  const first = await hook(1, "Approved");
  assert.equal(first.json.status, "accept");
  assert.equal(first.json.signature, md5(form.orderReference, "accept", first.json.time), "signed answer, otherwise the message repeats for 4 days");
  await hook(1, "Approved");
  await hook(1, "Declined", { reasonCode: 1101 });
  assert.equal(prisma.db.subs.length, 1, "repeated and late messages change nothing");
  assert.equal((await getAccess(prisma, "u1")).active, true);
  assert.equal(mails.length, 1);
  assert.equal((await call(`/payments/${p.id}`, user)).json.payment.status, "PAID");
  const { purchases } = (await call("/auth/purchases", user)).json;
  assert.deepEqual(purchases.map((x) => [x.name, x.priceUah]), [["Місяць", 2380]]);
});

run("day pass bought online waits for the first launch", {}, async ({ prisma, buy, hook }) => {
  await buy("DAY"); await hook(1, "Approved");
  const a = await getAccess(prisma, "u1");
  assert.deepEqual([a.active, a.pendingDayPasses], [false, 1]);
});

run("a declined card can be followed by a successful one", {}, async ({ prisma, user, call, buy, hook }) => {
  const p = await buy("DAY");
  await hook(1, "Declined", { reasonCode: 1104 });
  assert.equal((await call(`/payments/${p.id}`, user)).json.payment.status, "FAILED");
  await hook(1, "Approved");
  assert.equal(prisma.db.subs.length, 1);
});

run("forged messages and wrong amounts open nothing", {}, async ({ prisma, wfp, buy, hook, send }) => {
  await buy("MONTH");
  const good = wfp.notice(1, "Approved");
  for (const bad of [{ ...good, amount: 1 }, { ...good, merchantSignature: "" }, { ...good, merchantSignature: undefined }, { ...good, merchantAccount: "other" }, {}]) assert.equal((await send(bad)).status, 403);
  await hook(1, "Approved", { amount: 1 });
  await hook(1, "Approved", { currency: "USD" });
  assert.equal(prisma.db.subs.length, 0);
});

run("checkout needs sign-in, consent and a known plan; unfinished payment is reused", {}, async ({ wfp, user, call, buy }) => {
  assert.equal((await call("/payments/checkout", null, { kind: "DAY", consent: true })).status, 401);
  assert.equal((await call("/payments/checkout", user, { kind: "DAY" })).status, 400);
  assert.equal((await call("/payments/checkout", user, { kind: "YEAR", consent: true })).status, 400);
  const first = await buy("DAY"); const second = await buy("DAY");
  assert.equal(first.id, second.id);
  assert.equal(wfp.forms.length, 1);
});

run("a payment is visible only to its owner", {}, async ({ other, call, buy }) => {
  const p = await buy("DAY");
  assert.equal((await call(`/payments/${p.id}`, other)).status, 404);
  assert.equal((await call(`/payments/${p.id}`)).status, 401);
});

run("a lost message is recovered from the result page and by the periodic check", {}, async ({ prisma, wfp, user, app, call, buy }) => {
  const p = await buy("DAY");
  assert.equal((await call(`/payments/${p.id}`, user)).json.payment.status, "PENDING", "not known to WayForPay yet");
  wfp.orders.set(wfp.forms[0].orderReference, wfp.notice(1, "Approved"));
  assert.equal((await call(`/payments/${p.id}`, user)).json.payment.status, "PAID");

  await buy("MONTH");
  wfp.orders.set(wfp.forms[1].orderReference, wfp.notice(2, "Approved"));
  await app.locals.payments.sweep();
  assert.equal(prisma.db.subs.length, 1, "fresh payments are left alone");
  await app.locals.payments.sweep(new Date(Date.now() + 11 * 60 * 1000));
  assert.equal(prisma.db.subs.length, 2);
});

run("an abandoned payment is closed after two hours", {}, async ({ prisma, app, buy }) => {
  await buy("DAY");
  await app.locals.payments.sweep(new Date(Date.now() + 60 * 60 * 1000));
  assert.equal(prisma.db.payments[0].status, "PENDING");
  await app.locals.payments.sweep(new Date(Date.now() + 3 * 60 * 60 * 1000));
  assert.equal(prisma.db.payments[0].status, "FAILED");
});

run("a refund closes the plan it paid for and cannot be reopened", {}, async ({ prisma, buy, hook }) => {
  await buy("MONTH"); await hook(1, "Approved");
  await hook(1, "Refunded");
  assert.equal((await getAccess(prisma, "u1")).active, false);
  await hook(1, "Approved");
  assert.equal((await getAccess(prisma, "u1")).active, false);
});

run("an outage gives a clear error and leaves no open payment", {}, async ({ prisma, wfp, user, call }) => {
  wfp.down = true;
  assert.equal((await call("/payments/checkout", user, { kind: "DAY", consent: true })).status, 502);
  assert.equal(prisma.db.payments[0].status, "FAILED");
});

run("without shop keys payment is off", { account: "" }, async ({ user, call, send }) => {
  assert.equal((await call("/payments/config")).json.enabled, false);
  assert.equal((await call("/payments/checkout", user, { kind: "DAY", consent: true })).status, 503);
  assert.equal((await send({ merchantAccount: "", merchantSignature: "x" })).status, 403);
});

run("admin-only mode lets only admins pay", { adminOnly: true }, async ({ user, other, call }) => {
  assert.equal((await call("/payments/checkout", user, { kind: "DAY", consent: true })).status, 503);
  assert.equal((await call("/payments/checkout", other, { kind: "DAY", consent: true })).status, 201);
});

run("the return address accepts the POST from WayForPay and leads to the result page", {}, async ({ root }) => {
  const res = await fetch(`${root}/pay/abc`, { method: "POST", body: new URLSearchParams({ orderReference: "x" }), redirect: "manual" });
  assert.deepEqual([res.status, res.headers.get("location")], [303, "/#payment?id=abc"]);
});
