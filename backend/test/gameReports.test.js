const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const report = require("../src/games/report");
const { attachGame } = require("../src/games/engine");
const { games } = require("../src/games/registry");
const { createGameReports, listReports } = require("../src/lib/gameReports");

const FREE = ["greetings-wall", "photo-tree", "ceremony", "random-number"]; // ігри без раундів
const SECRET = "x".repeat(40);
const cookie = `funhost_token=${jwt.sign({ sub: "u1", jti: "laptop" }, SECRET)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("кожна гра каже рушію, на якому вона етапі, або свідомо не має раундів", () => {
  for (const g of games) assert.equal(typeof g.stage === "function", !FREE.includes(g.id), g.id);
});

// Гості без сокетів: перевіряємо самі лічильники. Годинник рухаємо вручну.
function room(stage) {
  const real = Date.now; let now = real();
  Date.now = () => now;
  const rep = report.create(stage), sockets = {};
  return {
    rep, skip: (s) => { now += s * 1000; }, restore: () => { Date.now = real; },
    join: (id, prev) => report.join(rep, { id }, prev, sockets[id] = {}),
    leave: (id, over) => report.leave(rep, sockets[id], over),
  };
}

test("хто дограв, хто вийшов посеред гри, хто повернувся і хто лише дивився", () => {
  const r = room("wait");
  try {
    for (const id of ["a", "b", "c", "d", "e", "out"]) r.join(id);
    r.leave("e"); r.skip(100);                 // пішов ще до старту
    report.setStage(r.rep, "play");
    r.skip(10); r.leave("a");                  // зник і повернувся з новим ключем
    r.skip(60); r.join("a2", "a");
    r.leave("b");                              // зник назовсім
    r.leave("out", true);                      // вибув за правилами й закрив сторінку
    r.skip(100); r.leave("c"); r.skip(5);      // телефон погас на самому фіналі
    report.setStage(r.rep, "end");
    r.skip(300); r.leave("d");                 // пішов після фіналу
    const s = report.summary(r.rep);
    assert.deepEqual([s.guests, s.finished, s.leftMid, s.returned, s.peak, s.rounds, s.roundsDone], [6, 4, 1, 1, 6, 1, 1]);
  } finally { r.restore(); }
});

test("гра без раундів: рахуємо за моментом, коли ведучий її закрив", () => {
  const r = room("free");
  try {
    r.join("a"); r.join("b"); r.skip(100); r.leave("a"); r.skip(100);
    r.rep.endedAt = report.sec(); r.skip(60); r.leave("b"); // гість закрив сторінку вже після ведучого
    const s = report.summary(r.rep);
    assert.deepEqual([s.finished, s.leftMid, s.rounds], [1, 1, null]);
  } finally { r.restore(); }
});

test("оновлення сайту посеред гри не робить гостей утікачами", () => {
  const r = room("wait");
  try {
    r.join("a"); r.join("b"); report.setStage(r.rep, "play"); r.skip(60);
    report.moved(r.rep); r.skip(3); r.join("a", "a"); r.skip(100);
    report.setStage(r.rep, "end");
    const s = report.summary(r.rep);
    assert.deepEqual([s.guests, s.finished, s.leftMid, s.peak, s.returned], [2, 1, 1, 2, 0]);
  } finally { r.restore(); }
});

test("рушій: звіт записується при відкритті гри й після того, як ведучий пішов; скасований раунд не рахується дограним", async () => {
  const server = http.createServer(), rows = [];
  const game = { id: "stage-test", maxPlayers: 10, createState: () => ({ phase: "wait" }), createPlayer: () => ({}), joinedInfo: () => ({}), stage: (r) => r.phase,
    onPlayerMessage() {}, onHostMessage(r, m) { r.phase = m.phase; }, tick: () => false, hostState: () => ({}), playerState: () => ({}) };
  const handle = attachGame(server, { game, jwtSecret: SECRET, canHost: async () => true, onReport: (row) => rows.push(row), hostGoneMs: 100 });
  await new Promise((r) => server.listen(0, r));
  const open = async (hello, ck) => {
    const ws = new WebSocket(`ws://localhost:${server.address().port}/ws/stage-test`, { headers: ck ? { cookie: ck } : {} });
    await new Promise((r) => ws.on("open", r));
    const first = new Promise((r) => ws.once("message", (d) => r(JSON.parse(d))));
    ws.send(JSON.stringify(hello));
    return { ws, first: await first };
  };
  const conns = [];
  try {
    const host = await open({ t: "host" }, cookie); conns.push(host);
    assert.equal(rows.length, 1); assert.equal(rows[0].endedAt, null);
    for (const name of ["А", "Б"]) conns.push(await open({ t: "join", room: host.first.id, name }));
    for (const phase of ["play", "wait", "play", "end"]) { host.ws.send(JSON.stringify({ t: "x", phase })); await sleep(120); }
    handle.sampleReports({ cpu: 10, memPct: 50, lagP99: 300, db: 5, err: 0, players: 2 }, 5);
    assert.equal(handle.openReports()[0].on, 2);
    host.ws.close(); await sleep(2300);
    const row = rows.at(-1);
    assert.equal(rows.length, 2); assert.equal(row.id, rows[0].id); assert.equal(row.userId, "u1"); assert.ok(row.endedAt);
    assert.deepEqual([row.guests, row.finished, row.leftMid, row.rounds, row.roundsDone, row.server.badSec], [2, 2, 0, 2, 1, 5]);
    assert.equal(handle.openReports().length, 0);
  } finally { conns.forEach((c) => c.ws.terminate()); handle.close(); server.close(); }
});

test("запис у базу: після збою рядок не губиться", async () => {
  let broken = true; const saved = [];
  const prisma = { gameReport: { upsert: async ({ create }) => { if (broken) throw new Error("немає зв'язку"); saved.push(create); } } };
  const reports = createGameReports({ prisma, monitor: {}, log: { error() {} } });
  await reports.save({ id: "1", guests: 1 }); await reports.save({ id: "1", guests: 2 });
  broken = false; await reports.flush();
  assert.deepEqual(saved, [{ id: "1", guests: 2 }]);
});

test("журнал: жива гра бере цифри з памʼяті, обірвана показує останній запис", async () => {
  const at = new Date();
  const base = { game: "loud-races", room: "1", demo: false, full: true, user: null, startedAt: at, endedAt: null, updatedAt: at, guests: 1 };
  const prisma = { gameReport: { findMany: async () => [{ ...base, id: "live" }, { ...base, id: "cut" }, { ...base, id: "old", full: false }] } };
  const { games: list, more } = await listReports(prisma, {}, [{ row: { id: "live", guests: 7 }, on: 5 }]);
  assert.equal(more, false);
  assert.deepEqual(list.map((g) => [g.live, g.cut, g.guests, g.online, g.endedAt]), [[true, false, 7, 5, null], [false, true, 1, 0, at], [false, false, 1, 0, null]]);
});
