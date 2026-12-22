const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const game = require("../src/games/who-among-us/game");
const G = require("../src/lib/eventGuests");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;
const JPEG = "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(300, 1)]).toString("base64");
const api = { emit() {}, send() {} };

// Кімната з n гостями в мережі (без бота й без вебсокета).
function room(n, extra) {
  const r = { players: new Map(), hostUserId: "u1", ...game.createState(extra) };
  const add = (i) => { const p = { id: `p${i}`, name: `Г${i}`, ws: {}, ...game.createPlayer(r) }; r.players.set(p.id, p); game.onJoin(r, p, { name: `Гість ${i}`, fact: `факт ${i}`, photo: JPEG }); return p; };
  for (let i = 0; i < n; i++) add(i);
  return { r, add, ps: () => [...r.players.values()] };
}
const host = (r, m) => game.onHostMessage(r, m, api);

test("who: only matching faces stay lit, the hidden guest never leaks to the screen", () => {
  const { r, ps } = room(8);
  host(r, { t: "round" });
  assert.equal(r.phase, "fact");
  const h = ps().find((p) => p.key === r.hidden);
  assert.equal(game.playerState(r, h, Date.now()).you, true);
  assert.equal(ps().filter((p) => game.playerState(r, p, Date.now()).you).length, 1);
  host(r, { t: "ask", q: " Ти   танцював? <b>" });
  assert.equal(r.q, "Ти танцював? b");
  const same = ps().filter((p) => p !== h).slice(0, 3);
  for (const p of ps()) game.onPlayerMessage(r, p, { t: "ans", yes: p === h || same.includes(p) });
  const state = game.hostState(r, Date.now());
  assert.equal(state.result, null); assert.equal(JSON.stringify(Object.keys(state)).includes("hidden"), false);
  host(r, { t: "close" });
  assert.equal(r.phase, "dim"); assert.deepEqual([...r.alive].sort(), [h, ...same].map((p) => p.key).sort());
  assert.deepEqual([r.stat.yes, r.stat.out], [50, 4]);
});

test("who: silence keeps a guest under suspicion; no answer from the hidden one voids the question", () => {
  const { r, ps } = room(5); host(r, { t: "round" });
  const h = ps().find((p) => p.key === r.hidden), other = ps().find((p) => p !== h);
  host(r, { t: "ask", q: "Так?" }); game.onPlayerMessage(r, other, { t: "ans", yes: true });
  game.tick(r, r.endAt + 1); assert.equal(r.phase, "question", "додатковий час, без натяку на загаданого");
  game.tick(r, r.endAt + 1); assert.equal(r.phase, "fact"); assert.equal(r.asked, 0); assert.equal(r.alive.size, 5);
  host(r, { t: "ask", q: "Так?" }); game.onPlayerMessage(r, h, { t: "ans", yes: false }); host(r, { t: "close" });
  assert.equal(r.alive.size, 5, "хто мовчав, не гасне");
});

test("who: one guess per round, earlier guesses are worth more, final and scores", () => {
  const { r, ps } = room(6); host(r, { t: "round" });
  const h = ps().find((p) => p.key === r.hidden), [a, b, c, d] = ps().filter((p) => p !== h);
  game.onPlayerMessage(r, a, { t: "bet", key: h.key }); game.onPlayerMessage(r, a, { t: "bet", key: b.key });
  assert.equal(a.bet.key, h.key); assert.equal(a.bet.pts, 500);
  game.onPlayerMessage(r, h, { t: "bet", key: a.key }); assert.equal(h.bet, null, "загаданий не ставить");
  game.onPlayerMessage(r, b, { t: "bet", key: b.key }); assert.equal(b.bet, null, "на себе не можна");
  host(r, { t: "final" }); assert.equal(r.phase, "fact", "фінал лише після запитання");
  for (let i = 0; i < 2; i++) { host(r, { t: "ask", q: "Питання" + i }); for (const p of ps()) game.onPlayerMessage(r, p, { t: "ans", yes: p !== d || i === 0 }); host(r, { t: "close" }); game.tick(r, r.endAt + 1); }
  assert.equal(r.alive.has(d.key), false);
  game.onPlayerMessage(r, b, { t: "bet", key: d.key }); assert.equal(b.bet, null, "на згасле обличчя не можна");
  game.onPlayerMessage(r, b, { t: "bet", key: h.key }); assert.equal(b.bet.pts, 400);
  host(r, { t: "final" }); assert.equal(r.phase, "final");
  game.onPlayerMessage(r, c, { t: "bet", key: h.key });
  assert.equal(game.hostState(r, Date.now()).votes[h.key], 1);
  host(r, { t: "closefinal" }); game.tick(r, r.endAt + 1);
  assert.equal(r.phase, "reveal"); assert.deepEqual([a.score, b.score, c.score, h.score, d.score], [500, 400, 100, 200, 0]);
  assert.equal(game.hostState(r, Date.now()).result.count, 3);
  const first = r.hidden; host(r, { t: "board" }); assert.equal(game.hostState(r, Date.now()).top[0].score, 500);
  host(r, { t: "round" }); assert.notEqual(r.hidden, first, "двічі поспіль того самого не загадуємо");
});

test("who: consent, removed guests and a hidden guest who leaves", () => {
  const { r, ps } = room(4); const [a, b, c, d] = ps();
  a.card.canPick = false; b.card.canPick = false; host(r, { t: "kick", key: c.key });
  for (let i = 0; i < 6; i++) { host(r, { t: "round" }); assert.equal(r.hidden, d.key); host(r, { t: "cancel" }); }
  assert.equal(game.playerState(r, c, Date.now()).removed, true); assert.equal(game.hostState(r, Date.now()).wall.length, 3);
  host(r, { t: "round" }); d.ws = null; const now = Date.now(); game.tick(r, now); game.tick(r, now + 30000);
  assert.equal(r.phase, "lobby"); assert.match(r.note, /вийшов/); assert.doesNotMatch(r.note, /Гість/);
});

function fakePrisma() {
  let seq = 0; const mk = () => "c" + String(++seq).padStart(24, "0");
  const users = ["u1", "u2"].map((id) => ({ id, email: `${id}@x.com`, status: "ACTIVE", emailVerifiedAt: new Date() }));
  const db = { timing: [{ id: "t1", userId: "u1", title: "Оля і Тарас", format: "wedding", formatName: "", date: "2099-01-01", endDate: "2099-01-01", city: "Львів", guestToken: null }], eventGuest: [], questionPreset: [], paid: true };
  const match = (row, w = {}) => Object.entries(w).every(([k, v]) => (k === "timing" ? db.timing.find((t) => t.id === row.timingId).endDate < v.endDate.lt : row[k] === v));
  const table = (name) => ({
    findFirst: async ({ where }) => { const x = db[name].find((t) => match(t, where)); return x ? { ...x, user: users.find((u) => u.id === x.userId) } : null; },
    findMany: async ({ where }) => db[name].filter((x) => match(x, where)),
    count: async ({ where }) => db[name].filter((x) => match(x, where)).length,
    create: async ({ data }) => { const x = { id: mk(), photoRev: 1, hidden: false, ...data }; db[name].push(x); return x; },
    update: async ({ where, data }) => { const x = db[name].find((t) => t.id === where.id); for (const [k, v] of Object.entries(data)) x[k] = v && v.increment ? x[k] + v.increment : v; return x; },
    updateMany: async ({ where, data }) => { const l = db[name].filter((x) => match(x, where)); l.forEach((x) => Object.assign(x, data)); return { count: l.length }; },
    deleteMany: async ({ where }) => { const n = db[name].length; db[name] = db[name].filter((x) => !match(x, where)); return { count: n - db[name].length }; },
  });
  return { db, user: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) ?? null }, timing: table("timing"), eventGuest: table("eventGuest"), questionPreset: table("questionPreset"),
    subscription: { findMany: async () => (db.paid ? [{ status: "ACTIVE", endsAt: new Date(Date.now() + 1e9), plan: { interval: "MONTH" } }] : []) } };
}

test("event guests API: QR questionnaire, privacy, moderation, presets, cleanup", async () => {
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
    const body = { name: "Аня", fact: "Умію  жонглювати", photo: JPEG };
    assert.equal((await call(`/join/${token}`, { method: "POST", data: { ...body, photo: undefined } })).status, 400);
    assert.equal((await call(`/join/${token}`, { method: "POST", data: { ...body, photo: "data:image/png;base64,AAAA" } })).status, 400);
    const made = await call(`/join/${token}`, { method: "POST", data: body });
    assert.equal(made.status, 201); const { secret, me } = made.json; assert.equal(me.fact, "Умію жонглювати");
    assert.equal((await call(`/join/${token}`)).json.me, null, "без секрету чужої анкети не видно");
    assert.equal((await call(`/join/${token}`, { secret })).json.me.name, "Аня");
    assert.equal((await call(`/photo/${me.photo}`)).type, "image/jpeg"); assert.equal((await call(`/photo/${me.id}.9`)).status, 404);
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
    await call(`/event/t1/${me.id}`, { who: "u1", method: "PATCH", data: { hidden: true } }); assert.equal(game.playerState(r, p2, 0).removed, true);
    assert.equal((await call(`/event/t1/${me.id}`, { who: "u2", method: "PATCH", data: { hidden: false } })).status, 404);

    const p = (await call("/presets", { who: "u1", method: "POST", data: { title: "Мій", questions: ["Ти тут?", "  Так? "] } })).json.preset;
    assert.deepEqual(p.questions, ["Ти тут?", "Так?"]); assert.equal((await call("/presets", { who: "u2" })).json.presets.length, 0);
    assert.equal((await call(`/presets/${p.id}`, { who: "u2", method: "DELETE" })).status, 404);
    assert.equal((await call(`/presets/${p.id}`, { who: "u1", method: "PUT", data: { title: "Мій", questions: [] } })).status, 400);

    prisma.db.paid = false; assert.equal((await call(`/join/${token}`)).json.code, "closed"); prisma.db.paid = true;
    await G.purgeOld(prisma); assert.equal(prisma.db.eventGuest.length, 1);
    prisma.db.timing[0].endDate = new Date(Date.now() - 9 * 86400000).toISOString().slice(0, 10);
    assert.equal((await call(`/join/${token}`)).json.code, "closed");
    await G.purgeOld(prisma); assert.equal(prisma.db.eventGuest.length, 0, "через 7 днів після свята");
  } finally { server.close(); }
});
