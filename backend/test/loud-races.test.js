const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachLoudRaces } = require("../src/games/loud-races");

const SECRET = "x".repeat(40);
const cookieFor = (sub) => `funhost_token=${jwt.sign({ sub }, SECRET)}`;

async function setup(canHost = async () => true) {
  const server = http.createServer((req, res) => res.end("ok"));
  const game = attachLoudRaces(server, { jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost });
  await new Promise((resolve) => server.listen(0, resolve));
  return { port: server.address().port, close() { game.close(); server.close(); } };
}

function client(port, { cookie, origin } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  const ws = new WebSocket(`ws://localhost:${port}/ws/loud-races`, { headers });
  const queue = [];
  const waiting = [];
  ws.on("message", (data) => {
    const m = JSON.parse(data);
    const i = waiting.findIndex((w) => w.pred(m));
    if (i >= 0) waiting.splice(i, 1)[0].resolve(m); else queue.push(m);
  });
  return {
    opened: new Promise((resolve, reject) => {
      ws.on("open", resolve);
      ws.on("error", reject);
      ws.on("unexpected-response", (req, res) => { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); });
    }),
    send: (o) => ws.send(JSON.stringify(o)),
    wait: (pred, ms = 3000) => {
      const i = queue.findIndex(pred);
      if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        waiting.push({ pred, resolve });
        setTimeout(() => reject(new Error("timeout waiting for message")), ms).unref();
      });
    },
    close: () => ws.terminate(),
  };
}

test("anonymous visitors cannot host a game", async () => {
  const s = await setup();
  const c = client(s.port);
  try {
    await c.opened;
    c.send({ t: "host" });
    const err = await c.wait((m) => m.t === "err");
    assert.equal(err.code, "auth");
  } finally { c.close(); s.close(); }
});

test("accounts that are not allowed to host are refused", async () => {
  const s = await setup(async () => false);
  const c = client(s.port, { cookie: cookieFor("u1") });
  try {
    await c.opened;
    c.send({ t: "host" });
    const err = await c.wait((m) => m.t === "err");
    assert.equal(err.code, "forbidden");
  } finally { c.close(); s.close(); }
});

test("a forged session cookie is treated as anonymous", async () => {
  const s = await setup();
  const c = client(s.port, { cookie: `funhost_token=${jwt.sign({ sub: "u1" }, "y".repeat(40))}` });
  try {
    await c.opened;
    c.send({ t: "host" });
    assert.equal((await c.wait((m) => m.t === "err")).code, "auth");
  } finally { c.close(); s.close(); }
});

test("host creates a room, guest joins without an account, race starts", async () => {
  const s = await setup();
  const host = client(s.port, { cookie: cookieFor("u1") });
  const guest = client(s.port);
  try {
    await host.opened; await guest.opened;
    host.send({ t: "host" });
    const room = await host.wait((m) => m.t === "room");
    assert.match(room.id, /^\d{6}$/);

    guest.send({ t: "join", room: room.id, name: "  Олег <b> " });
    const joined = await guest.wait((m) => m.t === "joined");
    assert.ok(joined.pid);

    const lobby = await host.wait((m) => m.t === "state" && m.players.length === 1);
    assert.equal(lobby.players[0].name, "Олег b");

    host.send({ t: "start" });
    await host.wait((m) => m.t === "state" && m.phase === "countdown");
    const me = await guest.wait((m) => m.t === "me" && m.phase === "countdown");
    assert.equal(me.n, 1);
  } finally { host.close(); guest.close(); s.close(); }
});

test("a guest cannot control the room", async () => {
  const s = await setup();
  const host = client(s.port, { cookie: cookieFor("u1") });
  const guest = client(s.port);
  try {
    await host.opened; await guest.opened;
    host.send({ t: "host" });
    const room = await host.wait((m) => m.t === "room");
    guest.send({ t: "join", room: room.id, name: "Гість" });
    await guest.wait((m) => m.t === "joined");
    guest.send({ t: "start" });
    guest.send({ t: "bot" });
    guest.send({ t: "clear" });
    await new Promise((r) => setTimeout(r, 400));
    const state = await host.wait((m) => m.t === "state" && m.players.length >= 1);
    assert.equal(state.phase, "lobby");
    assert.equal(state.players.length, 1);
  } finally { host.close(); guest.close(); s.close(); }
});

test("websocket upgrades from foreign origins are rejected", async () => {
  const s = await setup();
  const evil = client(s.port, { cookie: cookieFor("u1"), origin: "http://evil.example" });
  const ok = client(s.port, { cookie: cookieFor("u1"), origin: "http://localhost:5173" });
  try {
    await assert.rejects(evil.opened, /403/);
    await ok.opened;
  } finally { evil.close(); ok.close(); s.close(); }
});

test("demo room is closed when the demo time is over", async () => {
  const s = await setup(async () => ({ demoUntil: Date.now() + 500 }));
  const host = client(s.port, { cookie: cookieFor("u1") });
  try {
    await host.opened;
    host.send({ t: "host" });
    const room = await host.wait((m) => m.t === "room");
    assert.ok(room.id);
    const end = await host.wait((m) => m.t === "err" && m.code === "demo_end");
    assert.match(end.msg, /Демо/);
  } finally { host.close(); s.close(); }
});

test("game events are reported without breaking the game", async () => {
  const events = [];
  const server = http.createServer((req, res) => res.end("ok"));
  const game = attachLoudRaces(server, { jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost: async () => ({ demoUntil: Date.now() + 60000 }), onEvent: (e) => { events.push(e); throw new Error("boom"); } });
  await new Promise((resolve) => server.listen(0, resolve));
  const host = client(server.address().port, { cookie: cookieFor("u1") });
  try {
    await host.opened;
    host.send({ t: "host" });
    const room = await host.wait((m) => m.t === "room");
    assert.deepEqual(events, [{ game: "loud-races", type: "room_created", userId: "u1", demo: true, room: room.id }]);
  } finally { host.close(); game.close(); server.close(); }
});

// Скільки секунд їде гонщик, якщо весь час тримає однакову гучність.
function raceSeconds(level) {
  const game = require("../src/games/loud-races/game");
  const p = { id: "p1", ...game.createPlayer(), ws: {} };
  const r = { ...game.createState(), phase: "race", raceStart: Date.now(), players: new Map([[p.id, p]]) };
  const dt = 1 / 30, start = Date.now(), events = [];
  let t = 0;
  for (; r.phase === "race" && t < 300; t += dt) {
    const now = start + t * 1000;
    p.level = level; p.last = now;
    game.tick(r, now, dt, { emit: (e) => events.push(e) }, 1);
  }
  assert.equal(events.length, 1);
  assert.ok(Math.abs(events[0].sec - t) <= 1, "записаний час збігається з тривалістю гонки");
  assert.equal(game.hostState(r, Date.now()).sec, events[0].sec);
  return t;
}

test("a race lasts long enough even for a non-stop scream", () => {
  const scream = raceSeconds(1), loud = raceSeconds(0.6);
  assert.ok(scream > 30 && scream < 40, `крик: ${scream} с`);
  assert.ok(loud > 55 && loud < 70, `гучний голос: ${loud} с`);
});
