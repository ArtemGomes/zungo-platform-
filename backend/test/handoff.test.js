const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const v8 = require("node:v8");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame, shiftTimes } = require("../src/games/engine");
const { attachGames, games } = require("../src/games/registry");

const SECRET = "x".repeat(40);
const cookie = `funhost_token=${jwt.sign({ sub: "u1", jti: "laptop" }, SECRET)}`;
const jpeg = (kb) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(kb * 1024, 7)]).toString("base64")}`;

// Таблиця GameTransfer у пам'яті.
function fakePrisma() {
  const rows = [];
  const ok = (r, w = {}) => (!w.room || (w.room.in ? w.room.in.includes(r.room) : r.room === w.room)) && (w.part === undefined || r.part === w.part) && (!w.createdAt || r.createdAt < w.createdAt.lt);
  const add = (d) => rows.push({ ready: false, data: null, createdAt: new Date(), ...d });
  return { rows, auditLog: { create: async () => {} }, momentExample: { findMany: async () => [] }, gameTransfer: {
    create: async ({ data }) => add(data), createMany: async ({ data }) => data.forEach(add),
    findMany: async ({ where }) => rows.filter((r) => ok(r, where)).map((r) => ({ ...r })).sort((a, b) => a.part - b.part),
    deleteMany: async ({ where }) => { for (let i = rows.length - 1; i >= 0; i--) if (ok(rows[i], where)) rows.splice(i, 1); },
    update: async ({ where: { room_part: k }, data }) => Object.assign(rows.find((r) => r.room === k.room && r.part === k.part), data),
  } };
}
async function site(prisma) {
  const server = http.createServer((q, r) => r.end("ok"));
  const hub = attachGames(server, { jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, services: { prisma } });
  await new Promise((r) => server.listen(0, r));
  return { hub, port: server.address().port, stop: () => { hub.close(); server.close(); } };
}
function open(port, game, ck) {
  const ws = new WebSocket(`ws://localhost:${port}/ws/${game}`, { headers: ck ? { cookie: ck } : {} });
  const seen = [], waiting = [];
  ws.on("message", (d) => { const m = JSON.parse(d); seen.push(m); for (const w of waiting.splice(0)) if (w.pred(m)) w.resolve(m); else waiting.push(w); });
  ws.on("error", () => {});
  return { ws, seen, closed: new Promise((r) => ws.on("close", r)), ready: new Promise((r) => ws.on("open", r)), send: (o) => ws.send(JSON.stringify(o)),
    wait: (pred, ms = 6000) => new Promise((resolve, reject) => { waiting.push({ pred, resolve }); setTimeout(() => reject(new Error("timeout")), ms).unref(); }) };
}
async function enter(port, game, hello, ck) {
  const c = open(port, game, ck); await c.ready;
  const back = c.wait((m) => m.t === "room" || m.t === "joined" || m.t === "err", 12000); c.send(hello);
  const r = await back; assert.notEqual(r.t, "err", r.msg); return { ...c, r };
}

test("оновлення сайту посеред перегонів: гра, гості й позиції переїжджають на новий сервер", async () => {
  const prisma = fakePrisma(), old = await site(prisma);
  let fresh;
  try {
    const host = await enter(old.port, "loud-races", { t: "host" }, cookie);
    const a = await enter(old.port, "loud-races", { t: "join", room: host.r.id, name: "Аня" });
    const b = await enter(old.port, "loud-races", { t: "join", room: host.r.id, name: "Борис" });
    host.send({ t: "start" });
    const shout = setInterval(() => a.send({ t: "lvl", v: 1 }), 100);
    const before = await host.wait((m) => m.t === "state" && m.players[0].pos > 0.02, 9000);
    clearInterval(shout);

    fresh = await site(prisma); fresh.hub.handoff.start();
    // Гість потрапив на новий сервер ще до переїзду кімнати: він чекає, а не бачить «кімнату не знайдено».
    const early = enter(fresh.port, "loud-races", { t: "join", room: host.r.id, name: "Аня", pid: a.r.pid });
    await old.hub.handoff.leave(10000);
    assert.equal(await host.closed, 1012); await b.closed;

    assert.equal((await early).r.pid, a.r.pid);
    const host2 = await enter(fresh.port, "loud-races", { t: "host", room: host.r.id, key: host.r.key }, cookie);
    assert.equal(host2.r.id, host.r.id, "та сама кімната, QR-код не змінився");
    const b2 = await enter(fresh.port, "loud-races", { t: "join", room: host.r.id, name: "Борис", pid: b.r.pid });
    const after = await host2.wait((m) => m.t === "state" && m.players.every((p) => p.on));
    assert.equal(after.phase, "race");
    assert.deepEqual(after.players.map((p) => p.name), ["Аня", "Борис"]);
    assert.ok(after.players[0].pos >= before.players[0].pos, "позиція не втратилась");
    b2.send({ t: "lvl", v: 1 });
    const s = setInterval(() => b2.send({ t: "lvl", v: 1 }), 100);
    await host2.wait((m) => m.t === "state" && m.players[1].pos > 0.01); clearInterval(s);
    assert.equal(prisma.rows.length, 0, "у базі нічого не лишилося");
  } finally { old.stop(); if (fresh) fresh.stop(); }
});

test("фото гостей переїжджають разом із ялинкою, а в базі вони зашифровані", async () => {
  const prisma = fakePrisma(), old = await site(prisma), tree = require("../src/games/photo-tree/game");
  let fresh;
  try {
    const host = await enter(old.port, "photo-tree", { t: "host", settings: { moderation: false } }, cookie);
    const g = await enter(old.port, "photo-tree", { t: "join", room: host.r.id, name: "Секретне" });
    const hung = host.wait((m) => m.t === "state" && m.orns.length === 1); g.send({ t: "photo", photo: jpeg(5), big: jpeg(50) });
    const photo = (await hung).orns[0].photo;
    await old.hub.handoff.leave(10000);
    assert.ok(prisma.rows.length >= 2);
    assert.ok(prisma.rows.every((r) => !r.data.includes("Секретне") && !r.data.includes(Buffer.alloc(64, 7))));
    // Новий сервер стартує з порожньою пам'яттю: прибираємо фото, які в тесті лишилися в тому самому процесі.
    tree.onHostMessage(old.hub.get("photo-tree").peek(host.r.id, (r) => r), { t: "clear" });
    assert.equal(tree.getPhoto(host.r.id, photo), null);
    fresh = await site(prisma); fresh.hub.handoff.start();
    await enter(fresh.port, "photo-tree", { t: "host", room: host.r.id, key: host.r.key }, cookie);
    assert.equal(tree.getPhoto(host.r.id, photo, true).length, 50 * 1024 + 3);
  } finally { old.stop(); if (fresh) fresh.stop(); }
});

test("кімнату кожної гри можна запакувати", async () => {
  const quiz = { id: "q", title: "Т", caption: "", theme: "club", style: {}, answerSeconds: 10, questions: [{ text: "?", options: ["а", "б"], correct: 0 }] };
  for (const game of games) {
    const room = { id: "123456", players: new Map(), ...game.createState({ quiz, loadExamples: async () => [] }) };
    room.players.set("p", { id: "p", name: "Гість", ...game.createPlayer(room, {}) });
    const copy = { ...room, players: new Map(room.players) };
    const photos = game.pack ? game.pack(copy) : [];
    assert.ok(Array.isArray(photos), game.id);
    assert.deepEqual(v8.deserialize(v8.serialize(copy)).phase, room.phase, game.id);
    if (game.pack) assert.equal(typeof game.unpack, "function", game.id);
  }
});

test("пауза зсуває таймери, але не інші числа", () => {
  const now = Date.now(), same = { at: now }, o = { endAt: now + 5000, n: 7, inf: Infinity, zero: 0, id: "123456", m: new Map([["a", { off: now - 100 }]]), list: [same, same], self: null };
  o.self = o; shiftTimes(o, 3000, now);
  assert.deepEqual([o.endAt, o.n, o.inf, o.zero, o.m.get("a").off, same.at], [now + 8000, 7, Infinity, 0, now + 2900, now + 3000]);
});

test("помилка в одній кімнаті не зупиняє інші; незмінний стан не повторюється щоразу; мертвий зв'язок закривається", async () => {
  const quiet = console.error; console.error = () => {};
  const server = http.createServer((q, r) => r.end("ok"));
  const game = { id: "frail", maxPlayers: 5, createState: () => ({ bad: false }), createPlayer: () => ({}), joinedInfo: () => ({}), onPlayerMessage() {}, onHostMessage(r) { r.bad = true; }, tick(r) { if (r.bad) throw new Error("збій"); }, hostState: () => ({ x: 1 }), playerState: () => ({ y: 1 }) };
  const handle = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, pingMs: 150 });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  try {
    const bad = await enter(port, "frail", { t: "host" }, cookie), good = await enter(port, "frail", { t: "host" }, cookie);
    const g = await enter(port, "frail", { t: "join", room: good.r.id, name: "А" });
    const dead = await enter(port, "frail", { t: "join", room: good.r.id, name: "Б" });
    dead.ws._socket.pause(); // телефон зник із мережі: нічого не чує й не відповідає
    bad.send({ t: "break" });
    await new Promise((r) => setTimeout(r, 1300));
    const n = g.seen.filter((m) => m.t === "me").length;
    assert.ok(n >= 2 && n <= 3, `однаковий стан надіслано ${n} разів`);
    assert.equal(handle.stats().players, 1, "зниклий телефон більше не рахується у грі");
  } finally { console.error = quiet; handle.close(); server.close(); }
});
