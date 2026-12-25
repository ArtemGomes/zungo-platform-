const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGames } = require("../src/games/registry");
const game = require("../src/games/random-number/game");

const room = () => { const r = game.createState(); return { r, host: (m) => game.onHostMessage(r, m), set: (settings) => game.onHostMessage(r, { t: "settings", settings }) }; };

test("Генератор чисел: без повторів випадає весь діапазон, далі нічого", () => {
  const { r, host, set } = room();
  set({ min: 5, max: 14 });
  for (let i = 0; i < 10; i++) host({ t: "draw" });
  assert.deepEqual([...r.used].sort((a, b) => a - b), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.equal(r.left, 0);
  host({ t: "draw" }); assert.equal(r.draw, 10, "вільних чисел немає");
  set({ max: 15 }); assert.equal(r.left, 1); host({ t: "draw" }); assert.equal(r.last, 15);
  host({ t: "reset" }); assert.deepEqual([r.used, r.last, r.left], [[], null, 11]);
});

test("Генератор чисел: з повторами всі числа діапазону випадають приблизно однаково часто", () => {
  const { r, host, set } = room(), n = new Map();
  set({ min: 0, max: 4, unique: false });
  for (let i = 0; i < 5000; i++) { host({ t: "draw" }); n.set(r.last, (n.get(r.last) || 0) + 1); }
  assert.deepEqual([...n.keys()].sort(), [0, 1, 2, 3, 4]);
  for (const c of n.values()) assert.ok(c > 800 && c < 1200, `випало ${c} разів`);
  assert.equal(r.left, 5);
  assert.equal(game.hostState(r).recent.length, 24, "ведучому надсилаємо лише останні");
});

test("Генератор чисел: неправильні налаштування не приймаємо", () => {
  const { r, set } = room();
  for (const s of [null, "x", { min: 100 }, { max: 1 }, { min: -1 }, { max: 10000 }, { min: 1.5 }, { max: "9" }, { look: "x" }, { pal: "x" }, { unique: 1 }, { pal: "random" }, { pal: "random", colors: { bg: "red", c: [] } }, { pal: "random", colors: { bg: "#112233", c: ["#112233", "url(x)", "#112233", "#112233"] } }]) set(s);
  assert.deepEqual([r.min, r.max, r.look, r.pal, r.unique, r.colors], [1, 100, "rubber", "disco", true, null]);
  const colors = { bg: "#112233", c: ["#ffffff", "#ffeeaa", "#aabbcc", "#ddeeff"] };
  set({ pal: "random", colors, look: "claw" }); assert.deepEqual([r.pal, r.colors, r.look], ["random", colors, "claw"]);
  set({ pal: "mint" }); assert.equal(r.colors, null);
});

test("Генератор чисел: набори кольорів на сторінці й на сервері однакові, випадкові кольори завжди читаються", () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../frontend/public/games/random-number/colors.js"), "utf8"), { window });
  const { PALS, random, contrast } = window.NumberColors;
  assert.deepEqual([...PALS.map((p) => p.id)], game.PALS);
  for (let i = 0; i < 500; i++) {
    const p = random(), { r, set } = room(); set({ pal: "random", colors: p }); assert.equal(r.pal, "random", JSON.stringify(p));
    assert.ok(p.c.some((c) => contrast(c, p.bg) > 3), `немає помітного кольору: ${JSON.stringify(p)}`);
  }
});

test("Генератор чисел: ведучий запускає, а за кодом гості не заходять", async () => {
  const SECRET = "x".repeat(40), server = http.createServer((q, r) => r.end("ok"));
  const hub = attachGames(server, { jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  const open = (headers) => { const ws = new WebSocket(`ws://localhost:${server.address().port}/ws/random-number`, { headers }); return { ws, ready: new Promise((r) => ws.on("open", r)), wait: (f) => new Promise((r) => ws.on("message", (d) => { const m = JSON.parse(d); if (f(m)) r(m); })) }; };
  const host = open({ cookie: `funhost_token=${jwt.sign({ sub: "u1" }, SECRET)}` }), guest = open({});
  try {
    await Promise.all([host.ready, guest.ready]);
    const got = host.wait((m) => m.t === "room"); host.ws.send(JSON.stringify({ t: "host" })); const { id } = await got;
    const drawn = host.wait((m) => m.t === "state" && m.draw === 1); host.ws.send(JSON.stringify({ t: "draw" }));
    const s = await drawn; assert.ok(s.last >= 1 && s.last <= 100); assert.equal(s.left, 99);
    assert.equal(hub.findRoom(id), null);
    const no = guest.wait((m) => m.t === "err" || m.t === "joined"); guest.ws.send(JSON.stringify({ t: "join", room: id, name: "Оля" }));
    assert.equal((await no).t, "err");
  } finally { host.ws.terminate(); guest.ws.terminate(); hub.close(); server.close(); }
});
