const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createPartnerNews } = require("../src/lib/partnerNews");
const { createApp } = require("../src/app");
const { shortName, maskEmail, commissionFor } = require("../src/lib/referrals");

const SECRET = "x".repeat(40);
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1";

// Підробна база: лише те, чого торкаються посилання, реєстрація і список людей.
function fakePrisma() {
  let seq = 0;
  const db = { users: [], links: [], payments: [], payouts: [], audit: [], plans: [], subs: [] };
  const match = (row, where) => Object.entries(where).every(([k, v]) => (row[k] ?? null) === v);
  const unique = (data, self) => {
    for (const k of ["code", "email", "userId"]) if (data[k] && db.links.some((l) => l !== self && l[k] === data[k])) throw Object.assign(new Error("unique"), { code: "P2002" });
  };
  const prisma = {
    db,
    $transaction: async (fn) => fn(prisma),
    $queryRaw: async () => [],
    plan: { upsert: async ({ create }) => ({ id: create.code, ...create }) },
    subscription: { findMany: async ({ where }) => db.subs.filter((s) => match(s, where)), create: async ({ data }) => { const s = { id: `s${++seq}`, ...data }; db.subs.push(s); return s; } },
    auditLog: { create: async ({ data }) => { db.audit.push(data); } },
    referralPayout: {
      findMany: async ({ where }) => db.payouts.filter((p) => match(p, where)),
      create: async ({ data }) => { const p = { id: `po${++seq}`, createdAt: new Date(), ...data }; db.payouts.push(p); return p; },
      deleteMany: async ({ where }) => { const before = db.payouts.length; db.payouts = db.payouts.filter((p) => !match(p, where)); return { count: before - db.payouts.length }; },
    },
    user: {
      findUnique: async ({ where }) => db.users.find((u) => match(u, where)) ?? null,
      create: async ({ data }) => { const u = { id: `u${++seq}`, status: "ACTIVE", emailVerifiedAt: null, createdAt: new Date(), ...data }; db.users.push(u); return u; },
      findMany: async ({ where, select }) => db.users.filter((u) => where.referralLinkId.in.includes(u.referralLinkId))
        .map((u) => ({ ...u, payments: db.payments.filter((p) => p.userId === u.id && p.status === select.payments.where.status) })),
    },
    emailToken: { create: async () => ({}) },
    referralLink: {
      findUnique: async ({ where }) => { const l = db.links.find((x) => match(x, where)); return l ? { ...l } : null; },
      findMany: async () => db.links.map((l) => ({ ...l, user: db.users.find((u) => u.id === l.userId) ?? null, payouts: db.payouts.filter((p) => p.linkId === l.id) })),
      create: async ({ data }) => { unique(data); const l = { id: `r${++seq}`, isActive: true, visits: 0, percent: 0, userId: null, createdAt: new Date(), ...data }; db.links.push(l); return l; },
      update: async ({ where, data }) => {
        const l = db.links.find((x) => match(x, where));
        unique(data, l);
        const { visits, ...rest } = data;
        if (visits) l.visits += visits.increment;
        return Object.assign(l, rest);
      },
      updateMany: async ({ where, data }) => { const hit = db.links.filter((l) => match(l, where)); hit.forEach((l) => Object.assign(l, data)); return { count: hit.length }; },
    },
  };
  return prisma;
}

async function start() {
  const prisma = fakePrisma();
  const addUser = (email, extra) => prisma.user.create({ data: { email, name: email, emailVerifiedAt: new Date(), ...extra } });
  const boss = await addUser("boss@x.com");
  const host = await addUser("olena@x.com");
  const app = createApp({ prisma, mailer: { sendVerification: async () => {} }, jwtSecret: SECRET, frontendUrl: "https://site.example", admins: ["boss@x.com"] });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const root = `http://localhost:${server.address().port}`;
  const call = async (path, who, body, method = body ? "POST" : "GET", ref) => {
    const cookie = [who && `funhost_token=${jwt.sign({ sub: who.id }, SECRET)}`, ref].filter(Boolean).join("; ");
    const res = await fetch(`${root}/api${path}`, { method, headers: { "content-type": "application/json", ...(cookie && { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const open = async (path, { cookie, ua = PHONE } = {}) => {
    const res = await fetch(root + path, { redirect: "manual", headers: { "user-agent": ua, ...(cookie && { cookie }) } });
    return { location: res.headers.get("location"), setCookie: res.headers.get("set-cookie"), cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
  const signUp = async (email, ref, name = "Марія Шевченко") => {
    await call("/auth/register", null, { name, email, password: "supersecret1" }, "POST", ref);
    return prisma.db.users.find((u) => u.email === email);
  };
  return { prisma, boss, host, call, open, signUp, close: () => server.close() };
}
const run = (name, fn) => test(name, async () => { const s = await start(); try { await fn(s); } finally { s.close(); } });

run("only an admin creates and sees partner links", async ({ prisma, boss, host, call }) => {
  for (const [method, path] of [["GET", ""], ["POST", ""], ["PATCH", "/r1"]]) {
    const body = method === "GET" ? undefined : { name: "Олена" };
    assert.equal((await call(`/admin/referrals${path}`, null, body, method)).status, 401);
    assert.equal((await call(`/admin/referrals${path}`, host, body, method)).status, 403);
  }
  assert.equal(prisma.db.links.length, 0);

  const made = await call("/admin/referrals", boss, { name: "Олена Коваль", email: "Olena@X.com", percent: 15 });
  assert.equal(made.status, 201);
  assert.deepEqual([made.json.links[0].url, made.json.links[0].email], ["https://site.example/r/olena-koval", "olena@x.com"]);
  assert.equal((await call("/admin/referrals", boss, { name: "Олена Коваль", email: "olena@x.com", percent: 15 })).status, 409, "одна пошта, одне посилання");
  assert.equal((await call("/admin/referrals", boss, { name: "Олена Коваль", email: "", percent: 15 })).json.links[1].url, "https://site.example/r/olena-koval-2");
  assert.equal((await call("/admin/referrals", boss, { name: "О", email: "", percent: 15 })).status, 400);
  assert.equal((await call("/admin/referrals", boss, { name: "Олена", email: "не пошта", percent: 15 })).status, 400);
});

run("a visit is remembered and credited to the partner at sign-up", async ({ prisma, boss, call, open, signUp }) => {
  await call("/admin/referrals", boss, { name: "Olena", email: "olena@x.com", percent: 15 });
  const [link] = prisma.db.links;
  const visit = await open("/r/Olena");
  assert.equal(visit.location, "/?r=olena", "код лишається в адресі для переходу з Instagram у Safari");
  assert.match(visit.setCookie, /^es_ref=olena;.*Max-Age=2592000.*HttpOnly.*SameSite=Lax/i);
  await open("/r/olena", { cookie: visit.cookie });
  await open("/r/olena", { ua: "TelegramBot (like TwitterBot)" });
  assert.equal(link.visits, 1, "повторний перехід і бот месенджера не рахуються");
  await open("/r/olena", { ua: `${PHONE} Telegram-Android/12.0` });
  assert.equal(link.visits, 2, "людина у вбудованому браузері Telegram рахується");
  assert.equal((await open("/?r=olena")).cookie, "es_ref=olena");
  assert.equal((await open("/?r=nobody")).setCookie, null);
  assert.deepEqual([(await open("/r/nobody")).location, (await open("/r/nobody")).setCookie], ["/", null]);

  assert.equal((await call("/referrals/current", null, null, "GET", visit.cookie)).json.active, true);
  assert.equal((await call("/referrals/current")).json.active, false);
  assert.equal((await signUp("maria@x.com", visit.cookie)).referralLinkId, link.id);
  assert.equal((await signUp("direct@x.com")).referralLinkId, undefined);
  assert.equal((await signUp("fake@x.com", "es_ref=nobody")).referralLinkId, undefined);

  link.email = "self@x.com";
  assert.equal((await signUp("self@x.com", visit.cookie)).referralLinkId, undefined, "власна реєстрація партнера не рахується");
  await call(`/admin/referrals/${link.id}`, boss, { isActive: false }, "PATCH");
  assert.equal((await signUp("late@x.com", visit.cookie)).referralLinkId, undefined, "вимкнене посилання не рахує");
  assert.equal((await open("/r/olena")).setCookie, null);
});

run("the partner sees masked people and purchases, the admin sees everything", async ({ prisma, boss, host, call, signUp }) => {
  await call("/admin/referrals", boss, { name: "Olena", email: "olena@x.com", percent: 15 });
  await call("/admin/referrals", boss, { name: "Інший", email: "", percent: 15 });
  const maria = await signUp("maria.shevchenko@gmail.com", "es_ref=olena");
  maria.emailVerifiedAt = new Date();
  await signUp("never-opened@x.com", "es_ref=olena");
  (await signUp("foreign@x.com", "es_ref=inshyi")).emailVerifiedAt = new Date();
  const refunded = await signUp("refund@x.com", "es_ref=olena", "Ігор");
  refunded.emailVerifiedAt = new Date();
  prisma.db.payments.push(
    { userId: maria.id, status: "PAID", planKind: "MONTH", amountUah: 2380, paidAt: new Date() },
    { userId: maria.id, status: "PAID", planKind: "DAY", amountUah: 350, paidAt: new Date() },
    { userId: refunded.id, status: "REFUNDED", planKind: "WEEK", amountUah: 870, paidAt: new Date() },
  );

  assert.equal((await call("/referrals/mine")).status, 401);
  assert.deepEqual((await call("/referrals/mine", boss)).json, { link: null }, "без посилання вкладки немає");
  const mine = (await call("/referrals/mine", host)).json;
  assert.deepEqual(mine.totals, { signups: 2, buyers: 1, purchases: 2 }, "непідтверджені не рахуються, повернення не є покупкою");
  assert.deepEqual(mine.people.map((p) => [p.name, p.email, p.purchases.map((b) => b.kind)]), [["Марія Ш.", "ma•••@gmail.com", ["MONTH", "DAY"]], ["Ігор", "re•••@x.com", []]]);
  const text = JSON.stringify(mine);
  for (const hidden of ["shevchenko", "Шевченко", "amountUah", "never-opened", "foreign"]) assert.equal(text.includes(hidden), false, hidden);

  const olena = (await call("/admin/referrals", boss)).json.links.find((l) => l.name === "Olena");
  assert.deepEqual(olena.totals, { signups: 2, unverified: 1, buyers: 1, purchases: 2, revenueUah: 2730 });
  assert.equal(olena.openedBy, "olena@x.com");
  assert.equal(olena.people.some((p) => p.email === "maria.shevchenko@gmail.com"), true);

  host.email = "olena.new@x.com";
  assert.equal((await call("/referrals/mine", host)).json.totals.signups, 2, "після зміни пошти кабінет лишається");
  await call(`/admin/referrals/${olena.id}`, boss, { email: "someone@x.com" }, "PATCH");
  assert.deepEqual((await call("/referrals/mine", host)).json, { link: null }, "нова пошта забирає кабінет у попереднього акаунта");
});

run("commission is fixed at payment, waits 14 days and is reduced by payouts and refunds", async ({ prisma, boss, host, call, signUp }) => {
  assert.equal((await call("/admin/referrals", boss, { name: "Olena" })).status, 400, "відсоток обов'язковий");
  assert.equal((await call("/admin/referrals", boss, { name: "Olena", percent: 101 })).status, 400);
  await call("/admin/referrals", boss, { name: "Olena", email: "olena@x.com", percent: 15 });
  const [link] = prisma.db.links;
  const maria = await signUp("maria@x.com", "es_ref=olena"), direct = await signUp("direct@x.com");
  maria.emailVerifiedAt = new Date();
  const pay = async (user, amountUah, daysAgo) => {
    const p = { userId: user.id, status: "PAID", planKind: "DAY", amountUah, paidAt: new Date(Date.now() - daysAgo * 86400000) };
    p.commissionKop = await commissionFor(prisma, p); prisma.db.payments.push(p); return p;
  };
  assert.equal((await pay(direct, 350, 20)).commissionKop, null);
  const old = await pay(maria, 350, 20);
  assert.equal(old.commissionKop, 5250);
  await call(`/admin/referrals/${link.id}`, boss, { percent: 10 }, "PATCH");
  assert.equal((await pay(maria, 2380, 1)).commissionKop, 23800);
  const mine = async () => (await call("/referrals/mine", host)).json;
  assert.deepEqual((await mine()).balance, { earnedKop: 29050, heldKop: 23800, paidKop: 0, dueKop: 5250 }, "старе нарахування не змінилося");

  const payouts = `/admin/referrals/${link.id}/payouts`;
  assert.equal((await call(payouts, host, { amountUah: 10 })).status, 403);
  assert.equal((await call(payouts, boss, { amountUah: 290.51 })).status, 400, "не більше, ніж нараховано");
  assert.equal((await call(payouts, boss, { amountUah: -5 })).status, 400);
  assert.equal((await call(payouts, boss, { amountUah: 52.5 })).status, 201);
  assert.equal((await mine()).balance.dueKop, 0);
  old.status = "REFUNDED";
  assert.equal((await mine()).balance.dueKop, -5250, "повернення після виплати лишається боргом партнера");
  const [payout] = (await mine()).payouts;
  assert.equal((await call(`${payouts}/${payout.id}`, host, undefined, "DELETE")).status, 403);
  assert.equal((await call(`${payouts}/${payout.id}`, boss, undefined, "DELETE")).status, 200);
  assert.deepEqual([(await mine()).payouts.length, prisma.db.audit.map((a) => a.action)], [0, ["referral.payout", "referral.payout_removed"]]);
});

run("the partner takes access instead of money only from the available sum", async ({ prisma, boss, host, call, signUp }) => {
  await call("/admin/referrals", boss, { name: "Olena", email: "olena@x.com", percent: 20 });
  const [link] = prisma.db.links;
  const maria = await signUp("maria@x.com", "es_ref=olena");
  const buy = (commissionKop, daysAgo) => prisma.db.payments.push({ userId: maria.id, status: "PAID", planKind: "MONTH", amountUah: 2380, commissionKop, paidAt: new Date(Date.now() - daysAgo * 86400000) });
  const take = (who, kind) => call("/referrals/mine/access", who, { kind });
  buy(47600, 3);
  assert.equal((await take(null, "DAY")).status, 401);
  assert.equal((await take(boss, "DAY")).status, 404, "не партнер");
  assert.equal((await take(host, "DAY")).status, 400, "14 днів ще не минуло");
  buy(47600, 15);
  assert.equal((await take(host, "WEEK")).status, 400, "бракує на тиждень");
  assert.equal((await take(host, "YEAR")).status, 400);
  const taken = await take(host, "DAY");
  assert.equal(taken.status, 201);
  assert.deepEqual([taken.json.balance.dueKop, taken.json.payouts[0].kind], [12600, "DAY"]);
  assert.equal((await take(host, "DAY")).status, 400, "двічі ті самі гроші не витратити");
  assert.deepEqual(prisma.db.subs.map((s) => [s.userId, s.status]), [[host.id, "PENDING"]]);
  assert.equal((await call(`/admin/referrals/${link.id}/payouts/${taken.json.payouts[0].id}`, boss, undefined, "DELETE")).status, 404, "узятий доступ не прибрати записом");
});

test("the bot tells the partner about a purchase and a refund, without the buyer's data", async () => {
  const prisma = fakePrisma(), sent = [];
  const host = await prisma.user.create({ data: { email: "olena@x.com", telegramChatId: "77" } });
  const quiet = await prisma.user.create({ data: { email: "quiet@x.com", telegramChatId: null } });
  const buyer = async (userId) => { const l = await prisma.referralLink.create({ data: { code: userId, name: "П", userId } }); return prisma.user.create({ data: { email: `b-${userId}@x.com`, name: "Марія", referralLinkId: l.id } }); };
  const news = createPartnerNews({ prisma, bot: { enabled: true, sendMessage: async (...a) => sent.push(a) }, frontendUrl: "https://site.example" });
  const now = new Date("2026-12-23T17:00:00Z"), paid = { userId: (await buyer(host.id)).id, planKind: "MONTH" };
  await news.purchased(paid, 35700, now);
  await news.refunded(paid, 35700);
  await news.purchased({ userId: (await buyer(quiet.id)).id, planKind: "DAY" }, 5250, now);
  assert.equal(sent.length, 2, "без прив'язаного Telegram бот мовчить");
  assert.equal(sent[0][0], "77");
  assert.match(sent[0][1], /«Місяць».*357 ₴[\s\S]*6 січня/);
  assert.equal(sent[0][2].reply_markup.inline_keyboard[0][0].url, "https://site.example/#cabinet?tab=partner");
  assert.match(sent[1][1], /повернули.*357 ₴/);
  assert.equal(JSON.stringify(sent).includes("Марія"), false);
});

test("names and e-mails are shortened for the partner", () => {
  assert.deepEqual(["Олена Коваль", " Олена ", "", "olena@x.com"].map(shortName), ["Олена К.", "Олена", "Без імені", "Без імені"]);
  assert.deepEqual(["olena@gmail.com", "ivo@x.com", "a@x.com"].map(maskEmail), ["ol•••@gmail.com", "i•••@x.com", "a•••@x.com"]);
});
