const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { ensureHostAccess, grant, getAccess } = require("../src/lib/access");

const SECRET = "x".repeat(40);
const DAY = 24 * 3600 * 1000;

// Мінімальна підробна база для Plan, Subscription, User та AuditLog.
function fakePrisma() {
  let seq = 0;
  const db = { users: [], plans: [], subs: [], audit: [], trials: [] };
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) => row[k] === v);
  const withPlan = (s) => ({ ...s, plan: db.plans.find((p) => p.id === s.planId) });
  return {
    db,
    user: {
      findUnique: async ({ where }) => db.users.find((u) => match(u, where)) ?? null,
      count: async ({ where } = {}) => db.users.filter((u) => !where?.emailVerifiedAt || u.emailVerifiedAt).length,
      findMany: async ({ where }) => db.users.filter((u) => where?.createdAt?.gte ? u.createdAt >= where.createdAt.gte : true).filter((u) => !where?.email?.contains || u.email.includes(where.email.contains.toLowerCase())),
    },
    plan: {
      upsert: async ({ where, create }) => db.plans.find((p) => p.code === where.code) ?? (db.plans.push({ id: `p${++seq}`, ...create }), db.plans.at(-1)),
    },
    subscription: {
      findMany: async ({ where }) => db.subs.filter((s) => match(s, where)).map(withPlan),
      findUnique: async ({ where }) => db.subs.find((s) => match(s, where)) ?? null,
      create: async ({ data }) => { const s = { id: `s${++seq}`, startsAt: null, endsAt: null, createdAt: new Date(), ...data }; db.subs.push(s); return s; },
      update: async ({ where, data }) => Object.assign(db.subs.find((s) => match(s, where)), data),
      updateMany: async ({ where, data }) => { const hit = db.subs.filter((s) => match(s, where)); hit.forEach((s) => Object.assign(s, data)); return { count: hit.length }; },
    },
    trialUsage: {
      findUnique: async ({ where }) => db.trials.find((t) => t.userId === where.userId) ?? null,
      create: async ({ data }) => { if (db.trials.some((t) => t.userId === data.userId)) throw new Error("unique"); db.trials.push({ ...data }); return data; },
    },
    auditLog: { findMany: async ({ where }) => db.audit.filter((a) => where.action.in.includes(a.action) && (a.createdAt || new Date()) >= where.createdAt.gte), create: async ({ data }) => { const row = { createdAt: new Date(), ...data }; db.audit.push(row); return row; } },
  };
}
const addUser = (prisma, id, email, extra = {}) => { const u = { id, email, name: id, status: "ACTIVE", emailVerifiedAt: new Date(), createdAt: new Date(), ...extra }; prisma.db.users.push(u); return u; };

test("day pass starts counting at the first launch and lasts 24 hours", async () => {
  const prisma = fakePrisma(); addUser(prisma, "u1", "a@x.com");
  assert.equal(await ensureHostAccess(prisma, "u1"), false, "no access by default");
  await grant(prisma, { userId: "u1", kind: "DAY", by: "admin" });
  const before = await getAccess(prisma, "u1");
  assert.equal(before.active, false); assert.equal(before.pendingDayPasses, 1);

  const t0 = new Date("2027-01-10T10:00:00Z");
  assert.equal(await ensureHostAccess(prisma, "u1", t0), true);
  assert.equal(prisma.db.subs[0].endsAt.getTime(), t0.getTime() + DAY);
  assert.equal(await ensureHostAccess(prisma, "u1", new Date(t0.getTime() + DAY - 1000)), true, "still valid before 24h");
  assert.equal(await ensureHostAccess(prisma, "u1", new Date(t0.getTime() + DAY + 1000)), false, "expired after 24h");
});

test("month grants start now and extend instead of overlapping", async () => {
  const prisma = fakePrisma(); addUser(prisma, "u1", "a@x.com");
  const now = new Date("2027-01-31T12:00:00Z");
  const m = await grant(prisma, { userId: "u1", kind: "MONTH", by: "admin" }, now);
  assert.equal(m.status, "ACTIVE");
  assert.equal(await ensureHostAccess(prisma, "u1", new Date(now.getTime() + DAY)), true);
  const m2 = await grant(prisma, { userId: "u1", kind: "MONTH", by: "admin" }, now);
  assert.equal(m2.startsAt.getTime(), m.endsAt.getTime(), "second period starts when the first ends");
  const w = await grant(prisma, { userId: "u1", kind: "WEEK", by: "admin" }, now);
  assert.equal(w.startsAt.getTime(), m2.endsAt.getTime(), "third period starts when the second ends");
  await assert.rejects(grant(prisma, { userId: "u1", kind: "YEAR", by: "admin" }, now), "річного тарифу більше немає");
  assert.equal(prisma.db.audit.filter((a) => a.action === "admin.grant").length, 3);
});

test("week grant lasts seven days and stacks after current access", async () => {
  const prisma = fakePrisma(); addUser(prisma, "u1", "a@x.com");
  const now = new Date("2026-12-28T12:00:00Z");
  const w = await grant(prisma, { userId: "u1", kind: "WEEK", by: "admin" }, now);
  assert.deepEqual([w.status, w.endsAt.toISOString()], ["ACTIVE", "2027-01-04T12:00:00.000Z"]);
  const w2 = await grant(prisma, { userId: "u1", kind: "WEEK", by: "admin" }, now);
  assert.equal(w2.startsAt.getTime(), w.endsAt.getTime());
  assert.equal(prisma.db.audit[0].metadata.amountUah, 870, "the price at the time of sale is kept");
});

async function start({ admins = ["boss@x.com"] } = {}) {
  const prisma = fakePrisma();
  const boss = addUser(prisma, "boss", "boss@x.com");
  const user = addUser(prisma, "u1", "client@x.com");
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", admins });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://localhost:${server.address().port}/api`;
  const cookie = (u) => `funhost_token=${jwt.sign({ sub: u.id }, SECRET)}`;
  const call = async (path, who, body) => {
    const res = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(who ? { cookie: cookie(who) } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  return { prisma, boss, user, call, close: () => server.close() };
}

test("admin API: only admins can list users, grant and revoke access", async () => {
  const { prisma, boss, user, call, close } = await start();
  try {
    assert.equal((await call("/admin/users")).status, 401, "anonymous");
    assert.equal((await call("/admin/users", user)).status, 403, "regular user");

    const list = await call("/admin/users?q=client", boss);
    assert.equal(list.status, 200);
    assert.equal(list.json.users.length, 1);
    assert.equal(list.json.users[0].access.active, false);

    assert.equal((await call("/admin/users/u1/grant", user, { kind: "MONTH" })).status, 403);
    assert.equal((await call("/admin/users/u1/grant", boss, { kind: "DECADE" })).status, 400);
    const g = await call("/admin/users/u1/grant", boss, { kind: "MONTH" });
    assert.equal(g.status, 201);
    assert.equal(g.json.user.access.active, true);

    const me = await call("/auth/me", user);
    assert.equal(me.json.user.access.active, true);
    assert.equal(me.json.user.isAdmin, false);
    assert.equal((await call("/auth/me", boss)).json.user.isAdmin, true);

    const subId = g.json.user.subscriptions[0].id;
    const r = await call(`/admin/subscriptions/${subId}/revoke`, boss, {});
    assert.equal(r.status, 200);
    assert.equal(r.json.user.access.active, false);
    assert.equal(prisma.db.audit.some((a) => a.action === "admin.revoke" && a.metadata.by === "boss@x.com"), true);
  } finally { close(); }
});

test("an admin e-mail that is not verified gets no admin rights", async () => {
  const { prisma, boss, call, close } = await start();
  try {
    prisma.db.users.find((u) => u.id === boss.id).emailVerifiedAt = null;
    assert.equal((await call("/admin/users", boss)).status, 403);
  } finally { close(); }
});

test("demo: one 5-minute run per account, reconnect allowed inside the window", async () => {
  const { claimDemo, getDemo, DEMO_MS } = require("../src/lib/access");
  const prisma = fakePrisma(); addUser(prisma, "u1", "a@x.com");
  const t0 = new Date("2026-12-20T10:00:00Z");
  assert.equal((await getDemo(prisma, "u1", t0)).available, true);
  const until = await claimDemo(prisma, "u1", t0);
  assert.equal(until.getTime(), t0.getTime() + DEMO_MS);
  const again = await claimDemo(prisma, "u1", new Date(t0.getTime() + 60000));
  assert.equal(again.getTime(), until.getTime());
  assert.equal(await claimDemo(prisma, "u1", new Date(t0.getTime() + DEMO_MS + 1)), null);
  const d = await getDemo(prisma, "u1", new Date(t0.getTime() + DEMO_MS + 1));
  assert.deepEqual([d.available, d.active], [false, false]);
  assert.equal(prisma.db.audit.filter((a) => a.action === "access.demo_started").length, 1);
});

test("admin stats: totals, funnel and daily series; admins only", async () => {
  const { prisma, boss, user, call, close } = await start();
  try {
    assert.equal((await call("/admin/stats", user)).status, 403);
    prisma.db.audit.push(
      { action: "game.room_created", userId: "u1", createdAt: new Date(), metadata: { demo: true } },
      { action: "game.room_created", userId: "u1", createdAt: new Date(), metadata: { demo: false } },
      { action: "game.race_finished", userId: "u1", createdAt: new Date(), metadata: { players: 7 } },
      { action: "game.race_finished", userId: "u1", createdAt: new Date(), metadata: { players: 4 } },
    );
    await call("/admin/users/u1/grant", boss, { kind: "MONTH" });
    const s = await call("/admin/stats", boss);
    assert.equal(s.status, 200);
    assert.equal(s.json.totals.users, 2);
    assert.equal(s.json.totals.activeAccess, 1);
    assert.equal(s.json.funnel.signups, 2);
    assert.equal(s.json.funnel.grants, 1);
    assert.equal(s.json.funnel.hosts, 1);
    assert.deepEqual([s.json.games.launchesDemo, s.json.games.launchesFull, s.json.games.races, s.json.games.avgPlayers], [1, 1, 2, 5.5]);
    assert.equal(s.json.daily.length, 30);
    assert.equal(s.json.daily.at(-1).launches, 2);
  } finally { close(); }
});

test("admin monitor: admins only, no personal data, counts requests and games", async () => {
  const { prisma, boss, user, call, close } = await start();
  try {
    prisma.$queryRaw = async () => [{ "?column?": 1 }];
    assert.equal((await call("/admin/monitor", user)).status, 403);
    const m = await call("/admin/monitor", boss);
    assert.equal(m.status, 200);
    for (const k of ["uptimeSec", "limits", "current", "games", "alerts", "history"]) assert.ok(k in m.json, k);
    assert.ok(m.json.limits.memBytes > 0 && m.json.limits.cores > 0);
    assert.ok(m.json.current.mem > 0);
    assert.equal(typeof m.json.current.db, "number");
    assert.equal(m.json.dbOk, true);
    assert.ok(Array.isArray(m.json.history) && m.json.history.length >= 1);
    assert.ok(!JSON.stringify(m.json).includes("@"));
  } finally { close(); }
});
