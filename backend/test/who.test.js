const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const game = require("../src/games/who-among-us/game");
const G = require("../src/lib/eventGuests");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;
const api = { emit() {}, send() {} };

// Кімната з n гостями в мережі (без бота й без вебсокета).
function room(n, extra) {
  const r = { players: new Map(), hostUserId: "u1", ...game.createState(extra) };
  const add = (i) => { const p = { id: `p${i}`, name: `Г${i}`, ws: {}, ...game.createPlayer(r) }; r.players.set(p.id, p); game.onJoin(r, p, { name: `Гість ${i}`, fact: `факт ${i}` }); return p; };
  for (let i = 0; i < n; i++) add(i);
  return { r, add, ps: () => [...r.players.values()] };
}
const host = (r, m) => game.onHostMessage(r, m, api);

const START = 1e12;
// Доводить раунд від «Почати» до запитання або до розкриття.
const open = (r) => { host(r, { t: "round" }); game.tick(r, r.endAt); };
const finish = (r) => { host(r, { t: "close" }); game.tick(r, r.endAt); };
const author = (r, ps) => ps().find((p) => p.key === r.author);

test("who: a fact with four names, the author never leaks to the screen before the reveal", () => {
  const { r, ps } = room(9); host(r, { t: "round" });
  assert.equal(r.phase, "pick"); let s = game.hostState(r, Date.now());
  assert.equal(s.wall.length, 9); assert.equal(s.wall.filter((w) => w.on).length, 4);
  game.onPlayerMessage(r, ps()[0], { t: "pick", key: r.options[0].key }); assert.equal(ps()[0].pick, null, "рано");
  game.tick(r, r.endAt); assert.equal(r.phase, "fact");
  const h = author(r, ps); s = game.hostState(r, Date.now());
  assert.equal(s.fact, h.card.fact); assert.equal(s.options.length, 4); assert.ok(s.options.some((o) => o.key === h.key));
  assert.equal(s.result, null); assert.equal("author" in s, false); assert.deepEqual(Object.keys(s.options[0]).sort(), ["key", "name"]);
  assert.equal(ps().filter((p) => game.playerState(r, p, Date.now()).you).length, 1);
  finish(r); assert.equal(r.phase, "reveal"); assert.equal(game.hostState(r, Date.now()).result.key, h.key);
});

test("who: one answer that can be changed, 100 points for the right one and for the author", () => {
  const { r, ps } = room(6); open(r);
  const h = author(r, ps), [a, b, c] = ps().filter((p) => p !== h), wrong = r.options.find((o) => o.key !== h.key && o.key !== a.key && o.key !== b.key).key;
  game.onPlayerMessage(r, h, { t: "pick", key: wrong }); assert.equal(h.pick, null, "автор не вгадує");
  game.onPlayerMessage(r, a, { t: "pick", key: a.key }); game.onPlayerMessage(r, a, { t: "pick", key: "zzz" }); game.onPlayerMessage(r, a, { t: "pick", key: {} }); assert.equal(a.pick, null, "ні себе, ні чужих ключів");
  game.onPlayerMessage(r, a, { t: "pick", key: wrong }); game.onPlayerMessage(r, a, { t: "pick", key: h.key }); game.onPlayerMessage(r, b, { t: "pick", key: wrong });
  assert.equal(game.hostState(r, Date.now()).answered, 2); assert.equal(game.hostState(r, Date.now()).voters, 5);
  finish(r); assert.deepEqual([a.score, b.score, c.score, h.score], [100, 0, 0, 100]);
  const { result } = game.hostState(r, Date.now()); assert.deepEqual([result.count, result.total, result.votes[h.key]], [1, 2, 1]);
});

test("who: everybody answered, so the timer does not run to the end; otherwise it does", () => {
  const { r, ps } = room(4); open(r); const h = author(r, ps);
  game.tick(r, r.openedAt + 1000); assert.equal(r.endAt - r.openedAt, 20000);
  for (const p of ps()) game.onPlayerMessage(r, p, { t: "pick", key: h.key });
  game.tick(r, r.openedAt + 4000); assert.equal(r.phase, "fact"); assert.ok(r.endAt - r.openedAt < 8000);
  game.tick(r, r.endAt); assert.equal(r.phase, "drum");
  const x = room(4); open(x.r); game.tick(x.r, x.r.endAt); assert.equal(x.r.phase, "drum");
});

test("who: every fact is shown once, faster guests rank higher, then the game starts over", () => {
  const { r, ps } = room(3), seen = new Set();
  for (let i = 0; i < 3; i++) { assert.equal(game.hostState(r, Date.now()).factsLeft, 3 - i); open(r); seen.add(r.author); finish(r); }
  assert.equal(seen.size, 3); host(r, { t: "round" }); assert.equal(r.phase, "board"); assert.match(r.note, /Усі факти/);
  const [a, b, c] = ps(); a.spent = 9000; b.spent = 4000; c.score = 300;
  assert.deepEqual(game.hostState(r, START).top.map((p) => p.name), [c, b, a].map((p) => p.card.name));
  assert.equal(game.playerState(r, b, START, game.shared(r)).place, 2);
  host(r, { t: "reset" }); assert.equal(r.phase, "lobby"); assert.equal(a.score, 0); assert.equal(game.hostState(r, START).factsLeft, 3);
});

test("who: four different names when the hall has namesakes", () => {
  const { r, add, ps } = room(0); for (let i = 0; i < 12; i++) add(i).card.name = ["Оля", "Ігор", "Марта", "Денис"][i % 4];
  for (let i = 0; i < 12; i++) { open(r); assert.equal(new Set(r.options.map((o) => o.name)).size, 4); finish(r); }
  assert.equal(ps().length, 12);
});

test("who: declined facts, skipping, removed guests and too few people", () => {
  const { r, ps } = room(4); const [a, b, c, d] = ps(); a.card.canPick = false;
  open(r); const first = r.author; host(r, { t: "skip" }); assert.equal(r.phase, "pick"); assert.notEqual(r.author, first); assert.notEqual(r.author, a.key);
  const h = author(r, ps); host(r, { t: "kick", key: h.key }); game.tick(r, Date.now()); assert.equal(r.phase, "lobby"); assert.equal(r.fact, "", "прибраний факт зникає з екрана");
  assert.equal(game.playerState(r, h, Date.now()).removed, true);
  game.onJoin(r, h, { name: "Знову", fact: "інше" }); assert.equal(game.playerState(r, h, Date.now()).removed, true, "перезавантаження не повертає");
  [b, c, d].find((p) => p !== h).ws = null; host(r, { t: "round" }); assert.equal(r.phase, "lobby"); assert.match(r.note, /троє/);
});

test("who: the author loses connection, the round goes on; a room from the previous version restarts", async () => {
  const { r, ps } = room(4); open(r); const h = author(r, ps); h.ws = null; game.tick(r, Date.now()); assert.equal(r.phase, "fact");
  finish(r); assert.equal(r.result.key, h.key); assert.equal(h.score, 100);
  const old = { eventId: null, title: "Свято", phase: "question", round: 2, hidden: "p0", alive: new Set(["p0"]), wall: [], players: new Map([["p0", { id: "p0", key: "p0", ws: null, score: 300, bet: null, card: { name: "Оля", fact: "ф", canPick: true, hidden: false, photo: "x" } }]]) };
  await game.unpack(old, [["x", Buffer.alloc(3)]], { prisma: null });
  assert.equal(old.phase, "lobby"); assert.equal(old.players.get("p0").score, 300); assert.equal(game.hostState(old, Date.now()).title, "Свято"); game.tick(old, Date.now());
});

function fakePrisma() {
  let seq = 0; const mk = () => "c" + String(++seq).padStart(24, "0");
  const users = ["u1", "u2"].map((id) => ({ id, email: `${id}@x.com`, status: "ACTIVE", emailVerifiedAt: new Date() }));
  const db = { timing: [{ id: "t1", userId: "u1", title: "Оля і Тарас", format: "wedding", formatName: "", date: "2099-01-01", endDate: "2099-01-01", city: "Львів", guestToken: null }], eventGuest: [], paid: true };
  const match = (row, w = {}) => Object.entries(w).every(([k, v]) => (k === "timing" ? db.timing.find((t) => t.id === row.timingId).endDate < v.endDate.lt : row[k] === v));
  const table = (name) => ({
    findFirst: async ({ where }) => { const x = db[name].find((t) => match(t, where)); return x ? { ...x, user: users.find((u) => u.id === x.userId) } : null; },
    findMany: async ({ where }) => db[name].filter((x) => match(x, where)),
    count: async ({ where }) => db[name].filter((x) => match(x, where)).length,
    create: async ({ data }) => { const x = { id: mk(), canPick: true, hidden: false, ...data }; db[name].push(x); return x; },
    update: async ({ where, data }) => { const x = db[name].find((t) => t.id === where.id); for (const [k, v] of Object.entries(data)) x[k] = v && v.increment ? x[k] + v.increment : v; return x; },
    updateMany: async ({ where, data }) => { const l = db[name].filter((x) => match(x, where)); l.forEach((x) => Object.assign(x, data)); return { count: l.length }; },
    deleteMany: async ({ where }) => { const n = db[name].length; db[name] = db[name].filter((x) => !match(x, where)); return { count: n - db[name].length }; },
  });
  return { db, user: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) ?? null }, timing: table("timing"), eventGuest: table("eventGuest"),
    subscription: { findMany: async () => (db.paid ? [{ status: "ACTIVE", endsAt: new Date(Date.now() + 1e9), plan: { interval: "MONTH" } }] : []) } };
}

test("event guests API: QR questionnaire, privacy, moderation, cleanup", async () => {
  const prisma = fakePrisma();
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", admins: [] });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const call = async (path, { who, secret, method = "GET", data } = {}) => {
    const headers = {}; if (who) headers.cookie = cookie(who); if (secret) headers["x-guest-secret"] = secret; if (data) headers["content-type"] = "application/json";
    const res = await fetch(`http://localhost:${server.address().port}/api/event-guests${path}`, { method, headers, body: data && JSON.stringify(data) });
    const text = await res.text(); let json = {}; try { json = JSON.parse(text); } catch { /* фото */ } return { status: res.status, text, json, type: res.headers.get("content-type") };
  };
  try {
    assert.equal((await call("/event/t1")).status, 401); assert.equal((await call("/event/t1", { who: "u2" })).status, 404);
    const { token } = (await call("/event/t1", { who: "u1" })).json;
    assert.equal((await call("/event/t1", { who: "u1" })).json.token, token, "QR-код постійний");
    const body = { name: "Аня", fact: "Умію  жонглювати" };
    assert.equal((await call(`/join/${token}`, { method: "POST", data: { name: "Аня", fact: " " } })).status, 400);
    const made = await call(`/join/${token}`, { method: "POST", data: body });
    assert.equal(made.status, 201); const { secret, me } = made.json; assert.equal(me.fact, "Умію жонглювати");
    assert.equal((await call(`/join/${token}`)).json.me, null, "без секрету чужої анкети не видно");
    assert.equal((await call(`/join/${token}`, { secret })).json.me.name, "Аня");
    const list = await call("/event/t1", { who: "u1" }); assert.equal(list.json.guests.length, 1); assert.doesNotMatch(list.text, /secret/i);

    // Гра бере анкету за секретом телефона, а не за ім'ям.
    const extra = await game.prepare({ event: "t1" }, "u1", { prisma }); assert.equal((await game.prepare({ event: "t1" }, "u2", { prisma })).error !== undefined, true);
    const r = { players: new Map(), ...game.createState(extra) };
    const join = (id, guest) => { const p = { id, ws: {}, ...game.createPlayer(r) }; r.players.set(id, p); game.onJoin(r, p, { name: "Аня", guest }); return p; };
    assert.equal(game.playerState(r, join("x", "wrong"), 0).need, true);
    const p1 = join("a", secret); p1.score = 300; const p2 = join("b", secret);
    assert.equal(p2.score, 300); assert.equal(r.players.has("a"), false, "друга вкладка переймає бали");
    await call(`/join/${token}`, { method: "POST", secret, data: { name: "Аня", fact: "Новий факт", canPick: false } });
    assert.equal(p2.card.fact, "Новий факт"); assert.equal(p2.card.canPick, false);
    await call(`/join/${token}`, { method: "POST", secret, data: { name: "Аня", fact: "Ще новіший" } }); assert.equal(p2.card.canPick, false, "давня відмова лишається");
    await call(`/event/t1/${me.id}`, { who: "u1", method: "PATCH", data: { hidden: true } }); assert.equal(game.playerState(r, p2, 0).removed, true);
    assert.equal((await call(`/event/t1/${me.id}`, { who: "u2", method: "PATCH", data: { hidden: false } })).status, 404);

    prisma.db.paid = false; assert.equal((await call(`/join/${token}`)).json.code, "closed"); prisma.db.paid = true;
    await G.purgeOld(prisma); assert.equal(prisma.db.eventGuest.length, 1);
    prisma.db.timing[0].endDate = new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10);
    assert.equal((await call(`/join/${token}`)).json.code, "closed");
    await G.purgeOld(prisma); assert.equal(prisma.db.eventGuest.length, 0, "через 7 днів після свята");
  } finally { server.close(); }
});
