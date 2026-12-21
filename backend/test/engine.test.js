const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const { games } = require("../src/games/registry");

const SECRET = "x".repeat(40);
const cookie = (sub) => `funhost_token=${jwt.sign({ sub }, SECRET)}`;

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

test("every registered game implements the module contract", () => {
  const required = ["id", "maxPlayers", "createState", "createPlayer", "joinedInfo", "onPlayerMessage", "onHostMessage", "tick", "hostState", "playerState"];
  const catalog = require("../src/modules/catalog/games.json").map((g) => g.id);
  for (const g of games) {
    for (const key of required) assert.ok(key in g, `${g.id} має містити ${key}`);
    assert.match(g.id, /^[a-z0-9-]+$/);
    assert.ok(catalog.includes(g.id), `${g.id} має бути в каталозі games.json`);
  }
  assert.equal(new Set(games.map((g) => g.id)).size, games.length, "id ігор мають бути унікальні");
});
