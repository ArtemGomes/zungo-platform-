const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const game = require("../src/games/winter-battle/game");
// Лічильник рухів працює в телефоні, тому беремо той самий файл, що й браузер.
const page = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../frontend/public/games/winter-battle/motion.js"), "utf8"), page);
const { createCounter } = page.window.BattleMotion;

const SECRET = "x".repeat(40);
const cookie = `funhost_token=${jwt.sign({ sub: "u1" }, SECRET)}`;

// Кімната без мережі: ті самі поля, що дає рушій. Гості вважаються під'єднаними (ws: {}).
function room() {
  const r = { players: new Map(), hostUserId: "u1", ...game.createState() }, events = [];
  const api = { emit: (e) => events.push(e), kick: (id) => r.players.delete(id), clearPlayers: () => r.players.clear() };
  let id = 0;
  return {
    r, events, api,
    join(team, extra = {}) { const p = { id: String(++id), name: "Гонщик", ws: {}, bot: false, ...game.createPlayer(r, {}) }; r.players.set(p.id, p); game.onJoin(r, p, { team, ...extra }); return p; },
    host: (m) => game.onHostMessage(r, m, api),
    // Одразу до змагання: відлік минув.
    play() { r.until = Date.now() - 1; game.tick(r, Date.now(), 0.03, api, 1); assert.equal(r.phase, "play"); },
    // Дії з паузою, щоб обмеження швидкості не заважало: кожна пачка «через секунду».
    act(p, t, n) { while (n > 0) { const k = Math.min(n, 3); for (const b of Object.values(p.budget)) b.at -= 2000; game.onPlayerMessage(r, p, { t, n: k }, api); n -= k; } },
    state: () => game.hostState(r, Date.now()),
  };
}

test("Зимовий батл: команди, імена й зміна команди лише до старту", () => {
  const b = room(), a = b.join("s"), c = b.join("щось"), d = b.join("e");
  assert.deepEqual([a.name, c.name, d.name], ["Сніговик 1", "Ельф 1", "Ельф 2"], "невідому команду замінено на меншу");
  game.onPlayerMessage(b.r, d, { t: "team", team: "s" }, b.api);
  assert.equal(d.name, "Сніговик 2");
  b.host({ t: "start" }); assert.equal(b.r.phase, "intro");
  game.onPlayerMessage(b.r, d, { t: "team", team: "e" }, b.api);
  game.onJoin(b.r, d, { team: "e" });
  assert.equal(d.team, "s", "під час гри команду змінити не можна, навіть після перепідключення");
});

test("Зимовий батл: без гостей в обох командах гра не починається", () => {
  const b = room(); b.join("s"); b.host({ t: "start" }); assert.equal(b.r.phase, "lobby");
  b.join("e"); b.host({ t: "start" }); assert.equal(b.r.phase, "intro");
});

test("Зимовий батл: рахунок середній на гостя, більша команда не має переваги", () => {
  const b = room(), one = b.join("s"), many = [b.join("e"), b.join("e"), b.join("e")];
  b.host({ t: "start" }); b.play();
  b.act(one, "tap", 12); many.forEach((p) => b.act(p, "tap", 9));
  assert.deepEqual(b.state().score, { s: 12, e: 9 });
  many[0].ws = null; assert.equal(b.state().score.e, 9, "хто вже грав, того рахуємо й після втрати зв'язку");
  const idle = b.join("e"); idle.ws = null; assert.equal(b.state().score.e, 9, "вимкнений телефон не тягне команду вниз");
});

test("Зимовий батл: зайві та неправильні повідомлення не дають балів", () => {
  const b = room(), p = b.join("s"); b.join("e");
  game.onPlayerMessage(b.r, p, { t: "tap", n: 5 }, b.api); assert.equal(p.n, 0, "до старту не рахуємо");
  b.host({ t: "start" }); b.play();
  for (let i = 0; i < 200; i++) game.onPlayerMessage(b.r, p, { t: "tap", n: 1e9 }, b.api);
  assert.ok(p.n <= 13, "швидше за людину не можна: " + p.n);
  const was = p.n; for (const n of [-5, "x", null, NaN, {}, undefined, 0.5]) game.onPlayerMessage(b.r, p, { t: "tap", n }, b.api);
  game.onPlayerMessage(b.r, p, { t: "mv", n: 3 }, b.api);
  assert.equal(p.n, was, "рухи у сніжках не рахуються");
});

test("Зимовий батл: уся гра, три конкурси, дотики замість рухів дешевші", () => {
  const b = room(), s = b.join("s"), e = b.join("e");
  b.host({ t: "start" }); b.play(); b.act(s, "tap", 10); b.act(e, "tap", 5);
  b.host({ t: "next" }); assert.equal(b.r.phase, "play", "далі можна лише після результату");
  b.r.until = Date.now() - 1; game.tick(b.r, Date.now(), 0.03, b.api, 1);
  assert.equal(b.r.phase, "result"); assert.deepEqual(b.state().wins, { s: 1, e: 0 });

  b.host({ t: "next" }); b.play(); assert.equal(b.state().contest, "dance");
  b.act(s, "tap", 12); b.act(e, "mv", 12);
  assert.deepEqual(b.state().score, { s: 6, e: 12 });
  b.host({ t: "stop" }); assert.deepEqual(b.state().wins, { s: 1, e: 1 });

  b.host({ t: "next" }); b.play(); assert.equal(b.state().contest, "round");
  b.act(e, "mv", 30); assert.equal(b.state().score.e, 50);
  b.act(e, "mv", 45); assert.equal(b.state().score.e, 100, "понад 100% не буває");
  game.tick(b.r, Date.now(), 0.03, b.api, 1); assert.equal(b.r.phase, "result", "замкнений хоровід завершує конкурс");
  assert.deepEqual(b.events.map((x) => x.type), ["game_finished"]);
  b.host({ t: "next" }); assert.equal(b.r.phase, "final"); assert.deepEqual(b.state().wins, { s: 1, e: 2 });
  const me = game.playerState(b.r, e, Date.now()); assert.deepEqual(me.total, { snow: 5, dance: 12, round: 75 });
  b.host({ t: "reset" }); assert.equal(b.r.phase, "lobby"); assert.deepEqual([s.total.snow, b.state().results.length, b.r.players.size], [0, 0, 2]);
});

test("Зимовий батл: однаковий рахунок дає нічию", () => {
  const b = room(); b.join("s"); b.join("e"); b.host({ t: "start" }); b.play(); b.host({ t: "stop" });
  assert.equal(b.r.results[0].win, null); assert.deepEqual(b.state().wins, { s: 0, e: 0 });
});

test("Зимовий батл: тестові гості грають і прибираються", () => {
  const b = room(); b.host({ t: "bot", n: 10 }); assert.deepEqual(b.state().count, { s: 5, e: 5 });
  b.host({ t: "bot", n: 1e9 }); assert.equal(b.r.players.size, 60);
  b.host({ t: "nobots" }); assert.equal(b.r.players.size, 0);
});

test("Зимовий батл: датчик рахує помахи, а не спокійний телефон", () => {
  const run = (f, o = { min: 3, gap: 250 }) => { const c = createCounter(o); let n = 0; for (let t = 0; t < 10000; t += 16) if (c(...f(t / 1000), t)) n++; return n; };
  assert.equal(run(() => [0, 9.8, 0]), 0, "лежить на столі");
  assert.equal(run((t) => [Math.sin(t * 90) * 0.6, 9.8, 0]), 0, "тремтить у руці");
  assert.equal(run((t) => [9.8 * Math.sin(t * 0.4), 9.8 * Math.cos(t * 0.4), 0]), 0, "повільно повертають");
  const waves = run((t) => [Math.sin(t * 2 * Math.PI) * 9, 9.8, 0]); assert.ok(waves >= 18 && waves <= 21, "помах туди й назад щосекунди: " + waves);
  assert.ok(run((t) => [Math.sin(t * 40) * 20, 9.8, 0]) <= 40, "дуже швидке трясіння обмежене");
  assert.equal(createCounter({ min: 3, gap: 250 })(null, undefined, NaN, 5), false);
});

test("Зимовий батл: 100 гостей грають одночасно через вебсокет", async () => {
  const server = http.createServer((q, r) => r.end("ok"));
  const handle = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  const all = [], open = (headers = {}) => new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${server.address().port}/ws/winter-battle`, { headers }); all.push(ws); ws.last = {}; ws.on("message", (d) => { const m = JSON.parse(d); ws.last[m.t] = m; }); ws.on("open", () => res(ws)); ws.on("error", rej); });
  const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error("не дочекались"); await new Promise((r) => setTimeout(r, 20)); } };
  const intro = game.INTRO_MS;
  try {
    const host = await open({ cookie }); host.send(JSON.stringify({ t: "host" })); await until(() => host.last.room);
    const guests = await Promise.all(Array.from({ length: 100 }, () => open()));
    guests.forEach((g, i) => g.send(JSON.stringify({ t: "join", room: host.last.room.id, team: i % 2 ? "s" : "e" })));
    await until(() => host.last.state && host.last.state.count.s === 50 && host.last.state.count.e === 50);
    host.send(JSON.stringify({ t: "start" })); await until(() => host.last.state.phase === "play", intro + 3000);
    // Кожен телефон двічі надсилає по 4 дотики: 800 сніжок.
    for (let k = 0; k < 2; k++) { guests.forEach((g) => g.send(JSON.stringify({ t: "tap", n: 4 }))); await new Promise((r) => setTimeout(r, 400)); }
    await until(() => host.last.state.thrown.s === 400 && host.last.state.thrown.e === 400);
    assert.deepEqual(host.last.state.score, { s: 8, e: 8 });
    await until(() => guests.every((g) => g.last.me && g.last.me.phase === "play" && g.last.me.n === 8));
  } finally { all.forEach((w) => w.terminate()); handle.close(); server.close(); }
});
