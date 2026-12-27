const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const game = require("../src/games/catch-moment/game");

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
  const ws = new WebSocket(`ws://localhost:${port}/ws/catch-moment`, { headers: withCookie ? { cookie } : {} });
  const queue = [], waiting = [];
  ws.on("message", (d) => {
    const m = JSON.parse(d); const i = waiting.findIndex((w) => w.pred(m));
    if (i >= 0) waiting.splice(i, 1)[0].resolve(m); else queue.push(m);
  });
  return {
    opened: new Promise((r) => ws.on("open", r)),
    send: (o) => ws.send(JSON.stringify(o)),
    wait(pred, ms = 3000) {
      // найсвіжіший стан: викидаємо застарілі повідомлення, що не підходять
      const i = queue.findIndex(pred); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((resolve, reject) => { waiting.push({ pred, resolve }); setTimeout(() => reject(new Error("timeout")), ms).unref(); });
    },
    close: () => ws.terminate(),
  };
}
async function guest(s, id, name) {
  const g = client(s.port); await g.opened;
  g.send({ t: "join", room: id, name });
  await g.wait((m) => m.t === "joined");
  return g;
}

test("settings are cleaned", () => {
  const s = game.cleanSettings({ secs: 7, triggers: [{ emoji: "🍷", word: "<b>вино</b>", task: "x" }, { word: "", task: "" }, null] });
  assert.equal(s.secs, 30); assert.equal(s.triggers.length, 1); assert.ok(!s.triggers[0].word.includes("<"));
  assert.ok(game.cleanSettings().triggers.length >= 5);
  assert.equal(game.cleanSettings({ secs: 3 }).secs, 3);
  assert.equal(game.cleanSettings({ maxPlayers: 1 }).maxPlayers, 100); assert.equal(game.cleanSettings({ maxPlayers: 12.4 }).maxPlayers, 12);
  assert.equal(game.cleanSettings({ maxPlayers: 999 }).maxPlayers, 100);
  assert.equal(game.cleanSettings({}).elim, "none"); assert.equal(game.cleanSettings({ elim: "manual" }).elim, "none"); assert.equal(game.cleanSettings({ elim: "last" }).elim, "last");
  assert.equal(game.cleanSettings({}).mode, "song");
  assert.equal(game.cleanSettings({ mode: "emoji" }).mode, "emoji");
  assert.equal(game.cleanSettings({ mode: "text" }).mode, "text");
  assert.equal(game.cleanSettings({ mode: "nonsense" }).mode, "song");

  // У режимі «смайлик» сам смайлик і є завданням — рядок без слова/тексту не повинен відкидатись.
  const emojiOnly = game.cleanSettings({ mode: "emoji", triggers: [{ emoji: "🥂", word: "", task: "" }, { emoji: "", word: "", task: "" }] });
  assert.equal(emojiOnly.triggers.length, 2);
  assert.equal(emojiOnly.triggers[0].emoji, "🥂");
  assert.equal(emojiOnly.triggers[1].emoji, "📸", "порожній смайлик підміняється дефолтним, а не відкидає рядок");
  // Але в режимі «пісня»/«текст» без слова й тексту рядок усе одно не рахується (нема що показати/вгадати).
  assert.equal(game.cleanSettings({ mode: "song", triggers: [{ emoji: "🥂", word: "", task: "" }] }).triggers.length, 0);
  assert.equal(game.cleanSettings({ mode: "text", triggers: [{ emoji: "🥂", word: "", task: "" }] }).triggers.length, 0);
});

test("song mode keeps the trigger secret from players; emoji/text modes reveal it", async () => {
  const s = await setup();
  try {
    const host = client(s.port, true); await host.opened;
    host.send({ t: "host", settings: { mode: "song" } });
    const { id } = await host.wait((m) => m.t === "room");
    const a = await guest(s, id, "А"); await guest(s, id, "Б");
    host.send({ t: "newround", i: 0 });
    await host.wait((m) => m.t === "state" && m.phase === "listen");
    const meSong = await a.wait((m) => m.t === "me" && m.phase === "listen");
    assert.equal(meSong.trigInfo, null);

    host.send({ t: "settings", settings: { mode: "emoji" } });
    await host.wait((m) => m.t === "state" && m.settings.mode === "emoji");
    const meEmoji = await a.wait((m) => m.t === "me" && m.trigInfo);
    assert.equal(meEmoji.trigInfo.emoji, "🍷"); assert.equal(meEmoji.trigInfo.task, "селфі з келихом");
  } finally { s.close(); }
});

test("full flow: round, photos in order, judging, elimination, winner, gallery prize", async () => {
  const s = await setup();
  try {
    const host = client(s.port, true); await host.opened;
    host.send({ t: "host", settings: { secs: 15, elim: "last" } });
    const room = await host.wait((m) => m.t === "room"); const id = room.id;
    const a = await guest(s, id, "Оля"), b = await guest(s, id, "Богдан"), c = await guest(s, id, "Ірина");
    const st = (pred) => host.wait((m) => m.t === "state" && pred(m));

    // photo before the round is ignored
    a.send({ t: "shot", photo: jpeg() });
    host.send({ t: "newround", i: 1 });
    await st((m) => m.phase === "listen" && m.alive.length === 3 && m.trigInfo && m.trigInfo.word === "руки вгору");
    a.send({ t: "shot", photo: jpeg() });                 // ще не «знімаємо»
    host.send({ t: "go" });
    await st((m) => m.phase === "shoot" && m.left > 0);
    b.send({ t: "shot", photo: "data:image/jpeg;base64,AAAA" });   // не справжній JPEG
    c.send({ t: "shot", photo: jpeg() });
    a.send({ t: "shot", photo: jpeg() });
    a.send({ t: "shot", photo: jpeg() });                 // другий раз ігнорується
    const sh = await st((m) => m.phase === "shoot" && m.slots.filter(Boolean).length === 2);
    assert.equal(sh.slots[0].name, "Ірина"); assert.equal(sh.slots[1].name, "Оля"); assert.deepEqual(sh.waiting, ["Богдан"]);
    const me = await a.wait((m) => m.t === "me" && m.phase === "shoot" && m.sent);
    assert.equal(me.sent, true);
    const photoId = sh.slots[0].id;
    assert.ok(game.getPhoto(id, photoId) && game.getPhoto(id, photoId)[0] === 0xff);

    host.send({ t: "endshoot" });
    const j = await st((m) => m.phase === "judge");
    assert.equal(j.judge.length, 3);
    assert.equal(j.judge.find((x) => x.name === "Богдан").out, true);      // не встиг
    host.send({ t: "toggle", pid: j.judge.find((x) => x.name === "Оля").pid });
    host.send({ t: "toggle", pid: j.judge.find((x) => x.name === "Богдан").pid });   // помилував
    await st((m) => m.phase === "judge" && m.judge.filter((x) => x.out).length === 1 && m.judge.find((x) => x.name === "Оля").out);
    host.send({ t: "confirm" });
    const w = await st((m) => m.phase === "wait");         // Оля вибула, Богдана помилували
    assert.deepEqual(w.lastOut, ["Оля"]); assert.equal(w.alive.length, 2);
    const mine = await a.wait((m) => m.t === "me" && m.result === "out"); assert.equal(mine.alive, false);
    host.send({ t: "newround" });
    await st((m) => m.phase === "listen" && m.round === 2);
  } finally { s.close(); }
});

test("round with everyone marked out eliminates nobody; finish gives finalists; prize and restart", async () => {
  const s = await setup();
  try {
    const host = client(s.port, true); await host.opened;
    host.send({ t: "host", settings: { elim: "last" } });
    const { id } = await host.wait((m) => m.t === "room");
    const a = await guest(s, id, "А"), b = await guest(s, id, "Б");
    const st = (pred) => host.wait((m) => m.t === "state" && pred(m));
    host.send({ t: "newround" }); host.send({ t: "go" });
    await st((m) => m.phase === "shoot");
    a.send({ t: "shot", photo: jpeg() }); b.send({ t: "shot", photo: jpeg() });
    const j = await st((m) => m.phase === "judge");        // всі встигли → автоматично до перевірки
    for (const x of j.judge.filter((y) => !y.out)) host.send({ t: "toggle", pid: x.pid });
    await st((m) => m.phase === "judge" && m.judge.every((x) => x.out));
    host.send({ t: "confirm" });
    const w = await st((m) => m.phase === "wait");
    assert.equal(w.alive.length, 2); assert.deepEqual(w.lastOut, []);
    host.send({ t: "finish" });
    const f = await st((m) => m.phase === "final" && m.gallery.length === 2);
    assert.equal(f.winners.length, 2);
    host.send({ t: "fav", id: f.gallery[0].id });
    await st((m) => m.phase === "final" && m.fav === f.gallery[0].id);
    const mine = await (f.gallery[0].name === "А" ? a : b).wait((m) => m.t === "me" && m.fav);
    assert.equal(mine.fav, true);
    host.send({ t: "restart" });
    await st((m) => m.phase === "lobby" && m.lobby.length === 2);
    assert.equal(game.getPhoto(id, f.gallery[0].id), null);
  } finally { s.close(); }
});

test("late joiner becomes spectator", async () => {
  const s = await setup();
  try {
    const host = client(s.port, true); await host.opened;
    host.send({ t: "host", settings: { elim: "last" } });
    const { id } = await host.wait((m) => m.t === "room");
    await guest(s, id, "А"); await guest(s, id, "Б");
    host.send({ t: "newround" });
    await host.wait((m) => m.t === "state" && m.phase === "listen");
    const late = await guest(s, id, "Пізній");
    const me = await late.wait((m) => m.t === "me");
    assert.equal(me.alive, false);
  } finally { s.close(); }
});

test("player limit is configurable and can be changed; last submitter is marked out automatically", async () => {
  const s = await setup();
  try {
    const host = client(s.port, true); await host.opened;
    host.send({ t: "host", settings: { maxPlayers: 2, secs: 3, elim: "last" } });
    const { id } = await host.wait((m) => m.t === "room");
    const st = (pred) => host.wait((m) => m.t === "state" && pred(m));
    const a = await guest(s, id, "А"), b = await guest(s, id, "Б");
    const c = client(s.port); await c.opened; c.send({ t: "join", room: id, name: "В" });
    const err = await c.wait((m) => m.t === "err"); assert.match(err.msg, /забагато/);
    host.send({ t: "settings", settings: { maxPlayers: 3 } });
    await st((m) => m.settings.maxPlayers === 3 && m.settings.secs === 3);
    const c2 = await guest(s, id, "В");
    host.send({ t: "newround" }); host.send({ t: "go" });
    await st((m) => m.phase === "shoot" && m.secs === 3);
    a.send({ t: "shot", photo: jpeg() }); await new Promise((r) => setTimeout(r, 30));
    b.send({ t: "shot", photo: jpeg() }); await new Promise((r) => setTimeout(r, 30));
    c2.send({ t: "shot", photo: jpeg() });
    const j = await st((m) => m.phase === "judge");               // всі встигли → час закінчився раніше
    assert.deepEqual(j.judge.filter((x) => x.out).map((x) => x.name), ["В"]);   // останній
    host.send({ t: "newround" });
  } finally { s.close(); }
});

test("завдання йдуть по черзі самі, ведучий може обрати інше", () => {
  const triggers = ["раз", "два", "три"].map((task) => ({ emoji: "📸", word: "", task }));
  const r = { id: "q", players: new Map(), guest: false, ...game.createState({ settings: game.cleanSettings({ mode: "text", elim: "last", triggers }) }) };
  for (const id of ["1", "2"]) r.players.set(id, { id, name: id, hue: 1, ws: {}, ...game.createPlayer(r, {}) });
  const host = (o) => game.onHostMessage(r, o), task = () => game.hostState(r, Date.now()).trigInfo?.task;
  const shoot = () => { host({ t: "go" }); for (const p of r.players.values()) game.onPlayerMessage(r, p, { t: "shot", photo: jpeg() }); game.tick(r, Date.now()); for (const pid of [...r.out]) host({ t: "toggle", pid }); host({ t: "confirm" }); };
  host({ t: "newround" }); assert.equal(task(), "раз"); shoot();
  assert.equal(game.playerState(r, r.players.get("1"), Date.now()).trigInfo, null, "наступне завдання гостям ще не показуємо");
  host({ t: "newround" }); assert.equal(task(), "два"); shoot();
  host({ t: "trig", i: 0 }); host({ t: "newround" }); assert.equal(task(), "раз"); shoot();
  host({ t: "trig", i: 2 }); host({ t: "newround" }); assert.equal(task(), "три"); shoot();
  host({ t: "newround" }); assert.equal(task(), "раз", "після останнього знову перше");
  host({ t: "settings", settings: { triggers: [] } }); host({ t: "settings", settings: { triggers } }); assert.equal(task(), "раз");
});

test("усі грають до кінця: без вибування, новий гість одразу в грі, на тих, хто пішов, не чекаємо", () => {
  const triggers = ["раз", "два"].map((task) => ({ emoji: "📸", word: "", task }));
  const r = { id: "f", players: new Map(), guest: false, ...game.createState({ settings: game.cleanSettings({ mode: "text", triggers }) }) };
  const join = (id) => r.players.set(id, { id, name: id, hue: 1, ws: {}, ...game.createPlayer(r, {}) });
  const host = (o) => game.onHostMessage(r, o), st = () => game.hostState(r, Date.now()), me = (id) => game.playerState(r, r.players.get(id), Date.now());
  const shot = (id) => game.onPlayerMessage(r, r.players.get(id), { t: "shot", photo: jpeg() });
  join("1"); host({ t: "newround" }); assert.equal(r.phase, "shoot", "досить одного гостя, знімаємо одразу"); assert.equal(me("1").trigInfo.task, "раз");
  join("2"); assert.equal(me("2").alive, true);
  host({ t: "go" }); shot("1"); game.tick(r, Date.now()); assert.equal(r.phase, "shoot", "другий ще знімає");
  r.players.get("2").ws = null; game.tick(r, Date.now());
  assert.equal(r.phase, "wait"); assert.equal(st().shots.length, 1); assert.equal(st().played.task, "раз"); assert.equal(st().listDone, false);
  assert.equal(me("2").alive, true, "хто не встиг, лишається");
  r.players.get("2").ws = {}; host({ t: "newround" }); host({ t: "go" }); shot("2"); host({ t: "endshoot" });
  assert.equal(st().listDone, true); host({ t: "finish" });
  assert.deepEqual(st().winners, []); assert.equal(st().gallery.length, 2); assert.equal(me("1").winner, false);
  host({ t: "settings", settings: { elim: "last" } }); assert.deepEqual(st().winners, [], "фінал не змінюється від налаштувань");
  host({ t: "restart" }); host({ t: "newround" }); host({ t: "go" }); shot("1"); shot("2"); game.tick(r, Date.now());
  assert.equal(r.phase, "judge"); assert.deepEqual([...r.out], ["2"]); host({ t: "confirm" });
  assert.equal(r.phase, "final"); assert.equal(st().winners[0].id, "1");
  host({ t: "restart" }); join("3"); host({ t: "newround" }); host({ t: "go" }); for (const id of ["1", "2", "3"]) shot(id); game.tick(r, Date.now()); host({ t: "confirm" });
  assert.equal(me("3").alive, false); host({ t: "settings", settings: { elim: "none" } }); assert.equal(me("3").alive, true, "усі повертаються");
});
