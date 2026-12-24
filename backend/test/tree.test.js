const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const game = require("../src/games/photo-tree/game");

const SECRET = "x".repeat(40);
const cookie = `funhost_token=${jwt.sign({ sub: "u1" }, SECRET)}`;
const jpeg = () => "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(300)]).toString("base64");

async function setup() {
  const server = http.createServer((req, res) => res.end("ok"));
  const hub = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  return { port: server.address().port, close() { hub.close(); server.close(); } };
}
function client(port, withCookie) {
  const ws = new WebSocket(`ws://localhost:${port}/ws/photo-tree`, { headers: withCookie ? { cookie } : {} });
  const queue = [], waiting = [];
  ws.on("message", (d) => {
    const m = JSON.parse(d); const i = waiting.findIndex((w) => w.pred(m));
    if (i >= 0) waiting.splice(i, 1)[0].resolve(m); else queue.push(m);
  });
  return {
    opened: new Promise((r) => ws.on("open", r)),
    send: (o) => ws.send(JSON.stringify(o)),
    wait(pred, ms = 3000) {
      const i = queue.findIndex(pred); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((resolve, reject) => { waiting.push({ pred, resolve }); setTimeout(() => reject(new Error("timeout")), ms).unref(); });
    },
    close: () => ws.terminate(),
  };
}
async function guest(s, id, name, extra) {
  const g = client(s.port); await g.opened;
  g.send({ t: "join", room: id, name, ...(extra || {}) });
  await g.wait((m) => m.t === "joined");
  return g;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("settings are cleaned", () => {
  const d = game.cleanSettings();
  assert.equal(d.theme, "room"); assert.equal(d.moderation, true); assert.equal(d.maxOrn, 100); assert.equal(d.names, false);
  assert.equal(game.cleanSettings({ theme: "forest" }).theme, "forest");
  assert.equal(game.cleanSettings({ theme: "<script>" }).theme, "room");
  assert.equal(game.cleanSettings({ maxOrn: 3 }).maxOrn, 100); assert.equal(game.cleanSettings({ maxOrn: 999 }).maxOrn, 100);
  assert.equal(game.cleanSettings({ maxOrn: 24.4 }).maxOrn, 24);
  assert.equal(game.cleanSettings({ moderation: false }).moderation, false);
  assert.equal(game.cleanSettings({ names: true }).names, true);
});

test("moderation flow: pending, approve, reject, replace, unhang, theme, clear", async () => {
  const s = await setup();
  try {
    const host = client(s.port, true); await host.opened;
    host.send({ t: "host", settings: { maxOrn: 10 } });
    const room = await host.wait((m) => m.t === "room"); const id = room.id;
    const st = (pred) => host.wait((m) => m.t === "state" && pred(m));
    const a = await guest(s, id, "Оля"), b = await guest(s, id, "Богдан");
    const me = (g, pred) => g.wait((m) => m.t === "me" && pred(m));

    // не JPEG відхиляється
    a.send({ t: "photo", photo: "data:image/png;base64,AAAA" });
    await me(a, (m) => m.status === "none" && /Не вдалося/.test(m.note));

    await sleep(4100);
    a.send({ t: "photo", photo: jpeg() });
    let h = await st((m) => m.pending.length === 1 && m.orns.length === 0);
    const idA = h.pending[0].id; assert.equal(h.pending[0].name, "Оля");
    await me(a, (m) => m.status === "pending" && m.photo);

    b.send({ t: "photo", photo: jpeg() });
    h = await st((m) => m.pending.length === 2);
    const idB = h.pending.find((o) => o.name === "Богдан").id;

    host.send({ t: "approve", id: idA });
    host.send({ t: "reject", id: idB });
    h = await st((m) => m.orns.length === 1 && m.pending.length === 0);
    assert.equal(h.orns[0].slot, 0); assert.equal(h.free, 9); assert.equal(h.last, idA);
    await me(a, (m) => m.status === "hung");
    await me(b, (m) => m.status === "none" && !m.photo);

    // нове фото: старе висить, нове чекає; після схвалення нове займає те саме місце
    const oldPhoto = h.orns[0].photo;
    await sleep(4100);
    a.send({ t: "photo", photo: jpeg() });
    h = await st((m) => m.pending.length === 1 && m.orns.length === 1);
    const idA2 = h.pending[0].id;
    await me(a, (m) => m.status === "pending" && m.hungPhoto === oldPhoto);
    host.send({ t: "approve", id: idA2 });
    h = await st((m) => m.orns.length === 1 && m.orns[0].id === idA2);
    assert.equal(h.orns[0].slot, 0);
    assert.equal(game.getPhoto(id, oldPhoto), null);          // старе фото стерто

    // гість сам знімає прикрасу
    a.send({ t: "unhang" });
    h = await st((m) => m.orns.length === 0);

    // тема й налаштування від ведучого
    host.send({ t: "theme", theme: "hall" });
    await st((m) => m.settings.theme === "hall");
    await me(a, (m) => m.theme === "hall");
    host.send({ t: "settings", settings: { names: true, moderation: false, maxOrn: 40 } });
    await st((m) => m.settings.names && !m.settings.moderation && m.settings.maxOrn === 40);

    // без модерації фото одразу висить
    await sleep(4100);
    b.send({ t: "photo", photo: jpeg() });
    h = await st((m) => m.orns.length === 1 && m.pending.length === 0 && m.orns[0].name === "Богдан");

    host.send({ t: "clear" });
    await st((m) => m.orns.length === 0);
    [a, b].forEach((g) => g.close()); host.close();
  } finally { s.close(); }
});

test("tree fills up, approve-all, remote moderator, guests cannot moderate", async () => {
  const s = await setup();
  try {
    const host = client(s.port, true); await host.opened;
    host.send({ t: "host", settings: { maxOrn: 6 } });
    const room = await host.wait((m) => m.t === "room"); const id = room.id;
    const st = (pred) => host.wait((m) => m.t === "state" && pred(m));
    const first = await st((m) => typeof m.rk === "string"); const rk = first.rk;

    const gs = [];
    for (let i = 0; i < 6; i++) { const g = await guest(s, id, "Гість" + i); g.send({ t: "photo", photo: jpeg() }); gs.push(g); }
    let h = await st((m) => m.pending.length === 6);

    // звичайний гість не може схвалювати, навіть якщо вгадав команду
    gs[0].send({ t: "approve", id: h.pending[0].id });
    gs[0].send({ t: "approveall" });
    await sleep(300);
    h = await st(() => true); assert.equal(h.orns.length, 0);

    // пульт із правильним ключем
    const remote = await guest(s, id, "Пульт", { rk });
    const rm = await remote.wait((m) => m.t === "me" && m.mod && m.pending.length === 6);
    assert.equal(rm.free, 6);
    remote.send({ t: "approve", id: rm.pending[0].id });
    h = await st((m) => m.orns.length === 1);
    remote.send({ t: "approveall" });
    h = await st((m) => m.orns.length === 6 && m.pending.length === 0 && m.free === 0);
    assert.deepEqual(h.orns.map((o) => o.slot).sort(), [0, 1, 2, 3, 4, 5]);
    // пульт не рахується серед гостей
    assert.equal(h.guests, 6);

    // ялинка заповнена: новий гість чує про це
    const late = await guest(s, id, "Запізнілий");
    late.send({ t: "photo", photo: jpeg() });
    await late.wait((m) => m.t === "me" && m.full && /заповнена/.test(m.note));

    // зменшення ліміту не нижче кількості прикрас
    host.send({ t: "settings", settings: { maxOrn: 6 } });
    host.send({ t: "remove", id: h.orns[2].id });
    h = await st((m) => m.orns.length === 5 && m.free === 1);
    host.send({ t: "settings", settings: { maxOrn: 10 } });
    await st((m) => m.settings.maxOrn === 10 && m.free === 5);
    host.send({ t: "settings", settings: { maxOrn: 6 } });
    h = await st((m) => m.settings.maxOrn === 6);
    assert.ok(h.orns.every((o) => o.slot >= 0 && o.slot < 6));

    gs.forEach((g) => g.close()); remote.close(); late.close(); host.close();
  } finally { s.close(); }
});

test("big photo: served for the reveal, falls back to the small one, erased together, memory is capped", () => {
  const dataUrl = (n) => { const b = Buffer.alloc(n, 1); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return "data:image/jpeg;base64," + b.toString("base64"); };
  const r = { id: "big-test", ...game.createState({ settings: game.cleanSettings({ moderation: false }) }), players: new Map() };
  const add = (pid, big) => { game.onPlayerMessage(r, { id: pid, name: pid, nextAt: 0 }, { t: "photo", photo: jpeg(), big }); return r.orns.find((o) => o.pid === pid && o.status === "hung"); };

  const a = add("a", dataUrl(110000)), id = a.photo;
  assert.equal(game.getPhoto(r.id, id, true).length, 110000);
  assert.ok(game.getPhoto(r.id, id).length < 1000);

  // стара сторінка без великого фото, завелике або не JPEG: лишається мале
  for (const [pid, big] of [["b", undefined], ["c", dataUrl(130000)], ["d", "data:image/png;base64,AAAA"]]) {
    const o = add(pid, big);
    assert.equal(game.getPhoto(r.id, o.photo, true), game.getPhoto(r.id, o.photo));
  }

  // понад 48 МБ великих фото: найстаріше поступається місцем, мале лишається
  let last;
  for (let i = 0; i < 460; i++) { r.settings.maxOrn = 1000; last = add("p" + i, dataUrl(115000)); }
  assert.ok(game.getPhoto(r.id, id, true).length < 1000);
  assert.equal(game.getPhoto(r.id, last.photo, true).length, 115000);

  game.onHostMessage(r, { t: "clear" });
  assert.equal(game.getPhoto(r.id, last.photo, true), null);
});
