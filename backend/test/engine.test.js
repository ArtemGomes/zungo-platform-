const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const { games } = require("../src/games/registry");

const SECRET = "x".repeat(40);
const iat = Math.floor(Date.now() / 1000); // той самий cookie протягом усього файлу: один браузер
const cookie = (sub, jti = "laptop") => `funhost_token=${jwt.sign({ sub, iat, jti }, SECRET)}`;

// Мінімальна друга гра «Тапалка»: доводить, що рушій не прив'язаний до «Гучних перегонів».
const tapGame = {
  id: "tap-test",
  maxPlayers: 2,
  createState: () => ({ taps: 0 }),
  createPlayer: () => ({ n: 0 }),
  joinedInfo: () => ({ ok: true }),
  onPlayerMessage(r, p, m) { if (m.t === "tap") { p.n++; r.taps++; } },
  onHostMessage(r, m) { if (m.t === "zero") r.taps = 0; },
  tick: () => false,
  hostState: (r) => ({ taps: r.taps }),
  playerState: (r, p) => ({ mine: p.n }),
};

function open(port, path, ck) {
  const ws = new WebSocket(`ws://localhost:${port}${path}`, { headers: ck ? { cookie: ck } : {} });
  const queue = [], waiting = [];
  ws.on("message", (d) => { const m = JSON.parse(d); const i = waiting.findIndex((w) => w.pred(m)); if (i >= 0) waiting.splice(i, 1)[0].resolve(m); else queue.push(m); });
  return {
    ws, ready: new Promise((res, rej) => { ws.on("open", res); ws.on("error", rej); }),
    send: (o) => ws.send(JSON.stringify(o)),
    wait(pred, ms = 3000) {
      const i = queue.findIndex(pred); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((res, rej) => { waiting.push({ pred, resolve: res }); setTimeout(() => rej(new Error("timeout")), ms).unref(); });
    },
  };
}

test("engine runs any game module: host, guests, limits, state, events", async () => {
  const server = http.createServer((q, r) => r.end("ok"));
  const events = [];
  const handle = attachGame(server, { game: tapGame, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, onEvent: (e) => events.push(e) });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const conns = [];
  try {
    assert.equal(handle.wsPath, "/ws/tap-test");
    const host = open(port, "/ws/tap-test", cookie("u1")); conns.push(host.ws); await host.ready;
    host.send({ t: "host" });
    const room = await host.wait((m) => m.t === "room");
    assert.deepEqual(events.map((e) => [e.game, e.type]), [["tap-test", "room_created"]]);

    const g1 = open(port, "/ws/tap-test"); conns.push(g1.ws); await g1.ready;
    g1.send({ t: "join", room: room.id, name: "<b>Аня</b>" });
    assert.equal((await g1.wait((m) => m.t === "joined")).ok, true);
    g1.send({ t: "tap" }); g1.send({ t: "tap" });
    assert.equal((await host.wait((m) => m.t === "state" && m.taps === 2)).taps, 2);
    assert.equal((await g1.wait((m) => m.t === "me" && m.mine === 2)).mine, 2);

    const g2 = open(port, "/ws/tap-test"); conns.push(g2.ws); await g2.ready;
    g2.send({ t: "join", room: room.id, name: "Б" }); await g2.wait((m) => m.t === "joined");
    const g3 = open(port, "/ws/tap-test"); conns.push(g3.ws); await g3.ready;
    g3.send({ t: "join", room: room.id, name: "В" });
    assert.match((await g3.wait((m) => m.t === "err")).msg, /забагато/);

    g1.send({ t: "zero" }); // гість не керує кімнатою
    g2.send({ t: "tap" });
    assert.equal((await host.wait((m) => m.t === "state" && m.taps === 3)).taps, 3);
    host.send({ t: "zero" });
    assert.equal((await host.wait((m) => m.t === "state" && m.taps === 0)).taps, 0);

    // Пульт модератора з Telegram-бота (engine.js modState/modAction/findByHost):
    // авторизація — той самий акаунт, що запустив кімнату, а не ключ пульта.
    assert.equal(handle.findByHost("u1"), room.id);
    assert.equal(handle.findByHost("u2"), null);
    assert.equal(handle.modState(room.id, "u2"), null, "чужий акаунт не бачить кімнату");
    assert.equal(handle.modAction(room.id, "u2", { t: "tap" }), false, "чужий акаунт не керує кімнатою");
    assert.deepEqual(handle.modState(room.id, "u1"), { mine: 0 });
    assert.equal(handle.modAction(room.id, "u1", { t: "tap" }), true);
    assert.deepEqual(handle.modState(room.id, "u1"), { mine: 1 });
    assert.equal((await host.wait((m) => m.t === "state" && m.taps === 1)).taps, 1); // дія бота теж зараховується в загальний лічильник
  } finally { conns.forEach((c) => c.terminate()); handle.close(); server.close(); }
});

test("host_left: подія лише якщо ведучий не повернувся за hostGoneMs, і не раніше", async () => {
  const server = http.createServer((q, r) => r.end("ok"));
  const events = [];
  // Короткий hostGoneMs для тесту (у проді — 20с); сама логіка перевіряється раз на ~30 тіків (≈1с).
  const handle = attachGame(server, { game: tapGame, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, onEvent: (e) => events.push(e), hostGoneMs: 50 });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const conns = [];
  try {
    const host1 = open(port, "/ws/tap-test", cookie("u1")); conns.push(host1.ws); await host1.ready;
    host1.send({ t: "host" });
    const room = await host1.wait((m) => m.t === "room");

    // Ведучий перезавантажив сторінку (закрив і одразу перепідключився тим самим room+key) — «завершено» не шлеться.
    host1.ws.terminate();
    await new Promise((r) => setTimeout(r, 200));
    const host2 = open(port, "/ws/tap-test", cookie("u1")); conns.push(host2.ws); await host2.ready;
    host2.send({ t: "host", room: room.id, key: room.key });
    await host2.wait((m) => m.t === "room");
    await new Promise((r) => setTimeout(r, 1300));
    assert.ok(!events.some((e) => e.type === "host_left"), "перепідключення скасовує «завершено»");

    // Тепер ведучий остаточно пішов і не повернувся.
    host2.ws.terminate();
    await new Promise((r) => setTimeout(r, 1300));
    const left = events.find((e) => e.type === "host_left");
    assert.ok(left, "подія host_left має зʼявитись після того, як ведучий не повернувся");
    assert.equal(left.userId, "u1");
    assert.equal(left.room, room.id);
  } finally { conns.forEach((c) => c.terminate()); handle.close(); server.close(); }
});

test("findAllByHost: повертає всі активні кімнати одного акаунта (кілька вкладок)", async () => {
  const server = http.createServer((q, r) => r.end("ok"));
  const handle = attachGame(server, { game: tapGame, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const conns = [];
  try {
    const h1 = open(port, "/ws/tap-test", cookie("u1")); conns.push(h1.ws); await h1.ready;
    h1.send({ t: "host" }); const r1 = await h1.wait((m) => m.t === "room");
    const h2 = open(port, "/ws/tap-test", cookie("u1")); conns.push(h2.ws); await h2.ready;
    h2.send({ t: "host" }); const r2 = await h2.wait((m) => m.t === "room");
    const h3 = open(port, "/ws/tap-test", cookie("u2")); conns.push(h3.ws); await h3.ready;
    h3.send({ t: "host" }); await h3.wait((m) => m.t === "room");

    const mine = handle.findAllByHost("u1");
    assert.equal(mine.length, 2);
    assert.ok(mine.includes(r1.id) && mine.includes(r2.id));
    assert.equal(handle.findAllByHost("u3").length, 0);
  } finally { conns.forEach((c) => c.terminate()); handle.close(); server.close(); }
});

test("every registered game implements the module contract", () => {
  const required = ["id", "maxPlayers", "createState", "createPlayer", "joinedInfo", "onPlayerMessage", "onHostMessage", "tick", "hostState", "playerState"];
  const catalog = require("../src/modules/catalog/games.json").map((g) => g.id);
  for (const g of games) {
    for (const key of required) assert.ok(key in g, `${g.id} має містити ${key}`);
    assert.match(g.id, /^[a-z0-9-]+$/);
    assert.equal(catalog.includes(g.id), !g.noGuests, `${g.id} має бути в каталозі games.json, а помічник без гостей ні`);
  }
  assert.equal(new Set(games.map((g) => g.id)).size, games.length, "id ігор мають бути унікальні");
});

test("one computer at a time: other tabs are fine, another computer asks first, the game can be taken back", async () => {
  const server = http.createServer((q, r) => r.end("ok"));
  const ended = new Set(); // cookie, які вивели з акаунта
  let launches = 0;
  const hub = require("../src/games/registry").attachGames(server, { jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => { launches++; return true; }, loginActive: async (t) => !ended.has(t) });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const conns = [];
  const host = async (path, ck, extra) => { const c = open(port, path, ck); conns.push(c.ws); await c.ready; c.send({ t: "host", ...extra }); return c; };
  const isRoom = (m) => m.t === "room", isErr = (m) => m.t === "err";
  try {
    const a = await host("/ws/loud-races", cookie("u1", "a"));
    const room = await a.wait(isRoom);
    const guest = open(port, "/ws/loud-races"); conns.push(guest.ws); await guest.ready;
    guest.send({ t: "join", room: room.id, name: "Оля" }); await guest.wait((m) => m.t === "joined");
    const tab = await host("/ws/photo-tree", cookie("u1", "a"));
    await tab.wait(isRoom);
    await (await host("/ws/photo-tree", cookie("u2", "z"))).wait(isRoom); // чужий акаунт ні на що не впливає

    const before = launches;
    const b = await host("/ws/greetings-wall", cookie("u1", "b"));
    const busy = await b.wait(isErr);
    assert.equal(busy.code, "busy");
    assert.match(busy.msg, /Гучні перегони/);
    assert.equal(launches, before, "«день» і демо не починаються, доки не підтвердили");

    b.send({ t: "host", takeover: true });
    await b.wait(isRoom);
    assert.equal((await a.wait(isErr)).code, "moved");
    assert.equal((await tab.wait(isErr)).code, "moved", "зупиняються всі ігри того компʼютера");
    assert.deepEqual(hub.roomsOf("u1").filter((r) => r.laptop).map((r) => r.game), ["greetings-wall"]);
    assert.equal(hub.roomsOf("u2")[0].laptop, true);

    // Перенесли помилково: перший компʼютер повертає ту саму кімнату разом із гостями.
    const again = await host("/ws/loud-races", cookie("u1", "a"), { room: room.id, key: room.key, takeover: true });
    assert.equal((await again.wait(isRoom)).id, room.id);
    assert.equal((await again.wait((m) => m.t === "state")).players.length, 1);
    assert.equal((await b.wait(isErr)).code, "moved");

    // Вивели з акаунта: гра, що йде, переживає обрив звʼязку, а нову не почати.
    ended.add(cookie("u1", "a").split("=")[1]);
    again.ws.terminate();
    const back = await host("/ws/loud-races", cookie("u1", "a"), { room: room.id, key: room.key });
    assert.equal((await back.wait(isRoom)).id, room.id);
    assert.equal((await (await host("/ws/photo-tree", cookie("u1", "a"))).wait(isErr)).code, "auth");
  } finally { conns.forEach((c) => c.terminate()); hub.close(); server.close(); }
});
