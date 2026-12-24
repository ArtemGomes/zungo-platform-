const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const game = require("../src/games/yalynkobud/game");
// Лічильник рухів працює в телефоні, тому беремо той самий файл, що й браузер.
const page = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../frontend/public/games/yalynkobud/motion.js"), "utf8"), page);
const { createCounter } = page.window.PhoneMotion;

const SECRET = "x".repeat(40);
const cookie = `funhost_token=${jwt.sign({ sub: "u1" }, SECRET)}`;

// Кімната без мережі, час рухаємо самі: Date.now підмінено, щоб п'ять хвилин гри минули миттєво.
function room(t) {
  let now = 1e12; t.mock.method(Date, "now", () => now);
  const r = { players: new Map(), hostUserId: "u1", ...game.createState() }, events = [];
  const api = { emit: (e) => events.push(e), kick: (id) => r.players.delete(id), clearPlayers: () => r.players.clear() };
  let id = 0, n = 0;
  const b = {
    r, events, api,
    join(m = {}) { const p = { id: String(++id), name: m.name || "Гонщик", ws: {}, bot: false, ...game.createPlayer(r, {}) }; r.players.set(p.id, p); game.onJoin(r, p, m); return p; },
    host: (m) => game.onHostMessage(r, m, api),
    msg: (p, kind, k) => game.onPlayerMessage(r, p, { t: kind, n: k }, api),
    // each(секунда) викликаємо десять разів на секунду
    run(sec, each) { for (let i = 0; i < sec * 10; i++) { now += 100; if (each) each(); game.tick(r, now, 0.1, api, ++n); } },
    until(f, each, max = 1200) { let s = 0; while (!f()) { b.run(0.1, each); s += 0.1; if (s > max) throw new Error("не дочекались: " + r.phase + " " + r.pct); } return s; },
    state: () => game.hostState(r, now),
  };
  return b;
}
const start = (b) => { b.host({ t: "start" }); b.until(() => b.r.phase === "build"); };

test("Ялинкобуд: імʼя, чоловічок і старт лише з гостями", (t) => {
  const b = room(t); b.host({ t: "start" }); assert.equal(b.r.phase, "lobby");
  const a = b.join({ name: "Іра", look: 3 }), c = b.join({ look: 99 });
  assert.deepEqual([a.name, a.look, c.name], ["Іра", 3, "Майстер"]); assert.ok(c.look >= 0 && c.look < 10);
  game.onPlayerMessage(b.r, a, { t: "look", look: 7 }); assert.equal(a.look, 7);
  game.onPlayerMessage(b.r, a, { t: "look", look: "x" }); assert.equal(a.look, 7);
  b.host({ t: "len", min: 8 }); b.host({ t: "len", min: 100 }); assert.equal(b.r.min, 8);
  b.host({ t: "start" }); assert.equal(b.r.phase, "intro");
  b.host({ t: "len", min: 3 }); assert.equal(b.r.min, 8, "під час гри тривалість не змінюється");
});

test("Ялинкобуд: зайві та неправильні повідомлення не дають балів", (t) => {
  const b = room(t), p = b.join();
  b.msg(p, "tap", 5); assert.equal(p.n, 0, "до старту не рахуємо");
  start(b);
  for (let i = 0; i < 200; i++) b.msg(p, "tap", 1e9);
  assert.equal(p.n, 12, "швидше за людину не можна");
  b.run(2); for (const n of [-5, "x", null, NaN, {}, undefined, 0.5]) b.msg(p, "tap", n);
  b.msg(p, "mv", 3); b.msg(p, "hit", 3); assert.equal(p.n, 12, "під час будівництва рахуємо лише дотики");
});

for (const min of game.LENGTHS) test(`Ялинкобуд: гра на ${min} хв з усіма перешкодами, гірляндою і фіналом`, (t) => {
  const b = room(t), ps = Array.from({ length: 10 }, () => b.join()); b.host({ t: "len", min }); b.host({ t: "start" });
  const seen = []; let tick = 0;
  const play = () => {
    tick++; const s = b.r.phase === "event" ? b.r.ev.id : b.r.phase;
    if (b.r.ev && seen[seen.length - 1]?.i !== b.r.ev.i) seen.push({ ...b.r.ev });
    // звичайний гість: 3 дотики на секунду, 2 струси, 1 іграшка, 2 помахи по снігу, 1,3 лампочки
    const every = { build: 3.33, cat: 5, toys: 10, snow: 5, garland: 7.5 }[s];
    if (every && Math.floor(tick / every) !== Math.floor((tick - 1) / every)) ps.forEach((p) => b.msg(p, s === "build" ? "tap" : s === "cat" ? "mv" : "hit", 1));
  };
  const sec = b.until(() => b.r.phase === "final", play);
  assert.equal(seen.length, game.EVENTS_IN[min]); assert.deepEqual(seen.slice(0, 3).map((e) => e.id), ["cat", "toys", "snow"]);
  assert.equal(b.r.last.ok, true, "звичайний зал долає перешкоду");
  assert.ok(sec > min * 60 * 0.8 && sec < min * 60 * 1.15, `триває близько ${min} хв, а вийшло ${Math.round(sec)} с`);
  assert.deepEqual([b.state().pct, b.state().garland], [100, 1]);
  assert.deepEqual(b.events.map((x) => [x.type, x.players]), [["game_finished", 10]]);
  b.host({ t: "reset" }); assert.deepEqual([b.r.phase, b.r.pct, ps[0].n, b.r.min], ["lobby", 0, 0, min]);
});

test("Ялинкобуд: ялинку добудують, навіть якщо зал майже не грає", (t) => {
  const b = room(t), p = b.join(); b.join(); b.host({ t: "len", min: 3 }); start(b);
  const sec = b.until(() => b.r.phase === "final", () => { if (Math.random() < 0.05) b.msg(p, "tap", 1); });
  assert.ok(sec < 3 * 60 * 1.3, "зайняло " + sec);
});

test("Ялинкобуд: невдала перешкода трохи ламає ялинку, а кота можна струсити й дотиками", (t) => {
  const b = room(t), p = b.join(); start(b);
  b.until(() => b.r.phase === "event", () => b.msg(p, "tap", 1)); const was = b.r.pct;
  b.until(() => b.r.phase === "build"); assert.deepEqual([b.r.last.ok, Math.round(was - b.r.pct)], [false, 3]);
  const n = p.n; b.msg(p, "tap", 1); assert.equal(p.n, n, "під час паузи після перешкоди не рахуємо");
  b.r.evDone = 0; b.until(() => b.r.phase === "event", () => b.msg(p, "tap", 1));
  b.until(() => b.r.phase === "build", () => b.msg(p, "tap", 1)); assert.equal(b.r.last.ok, true);
});

test("Ялинкобуд: ведучий може пропустити далі, місця рахуються за балами", (t) => {
  const b = room(t), a = b.join(), c = b.join(); start(b); b.msg(a, "tap", 3); b.msg(c, "tap", 5);
  b.host({ t: "next" }); assert.equal(b.r.phase, "garland"); b.msg(a, "hit", 1);
  b.host({ t: "next" }); assert.equal(b.r.phase, "final");
  const me = (p) => game.playerState(b.r, p, Date.now());
  assert.deepEqual([me(a).n, me(a).place, me(c).n, me(c).place, me(c).all], [8, 1, 5, 2, 2]);
});

test("Ялинкобуд: тестові гості грають самі й прибираються", (t) => {
  const b = room(t); b.host({ t: "bot", n: 10 }); b.host({ t: "len", min: 3 }); start(b);
  b.until(() => b.r.phase === "final"); assert.ok(b.state().total > 1000);
  b.host({ t: "reset" }); b.host({ t: "bot", n: 1e9 }); assert.equal(b.r.players.size, 60);
  b.host({ t: "nobots" }); assert.equal(b.r.players.size, 0);
});

test("Ялинкобуд: датчик рахує струси, а не спокійний телефон", () => {
  const run = (f, o = { min: 7, gap: 180 }) => { const c = createCounter(o); let n = 0; for (let t = 0; t < 10000; t += 16) if (c(...f(t / 1000), t)) n++; return n; };
  assert.equal(run(() => [0, 9.8, 0]), 0, "лежить на столі");
  assert.equal(run((t) => [Math.sin(t * 90) * 0.6, 9.8, 0]), 0, "тремтить у руці");
  assert.equal(run((t) => [9.8 * Math.sin(t * 0.4), 9.8 * Math.cos(t * 0.4), 0]), 0, "повільно повертають");
  const n = run((t) => [Math.sin(t * 3 * 2 * Math.PI) * 18, 9.8, 0]); assert.ok(n >= 35 && n <= 60, "трясуть тричі на секунду: " + n);
  assert.equal(createCounter({ min: 7, gap: 180 })(null, undefined, NaN, 5), false);
});

test("Ялинкобуд: 100 гостей тапають одночасно через вебсокет", async () => {
  const server = http.createServer((q, r) => r.end("ok"));
  const handle = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  const all = [], open = (headers = {}) => new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${server.address().port}/ws/yalynkobud`, { headers }); all.push(ws); ws.last = {}; ws.on("message", (d) => { const m = JSON.parse(d); ws.last[m.t] = m; }); ws.on("open", () => res(ws)); ws.on("error", rej); });
  const until = async (f, ms = 9000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error("не дочекались"); await new Promise((r) => setTimeout(r, 20)); } };
  try {
    const host = await open({ cookie }); host.send(JSON.stringify({ t: "host" })); await until(() => host.last.room);
    const guests = await Promise.all(Array.from({ length: 100 }, () => open()));
    guests.forEach((g, i) => g.send(JSON.stringify({ t: "join", room: host.last.room.id, name: "Гість " + i, look: i % 10 })));
    await until(() => host.last.state && host.last.state.count === 100);
    host.send(JSON.stringify({ t: "start" })); await until(() => host.last.state.phase === "build");
    for (let k = 0; k < 2; k++) { guests.forEach((g) => g.send(JSON.stringify({ t: "tap", n: 4 }))); await new Promise((r) => setTimeout(r, 400)); }
    await until(() => host.last.state.total === 800); assert.ok(host.last.state.pct > 0);
    await until(() => guests.every((g) => g.last.me && g.last.me.phase === "build" && g.last.me.n === 8 && g.last.me.place === 1));
  } finally { all.forEach((w) => w.terminate()); handle.close(); server.close(); }
});
