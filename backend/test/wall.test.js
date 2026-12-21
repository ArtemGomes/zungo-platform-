const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const game = require("../src/games/greetings-wall/game");

const SECRET = "x".repeat(40);
const cookie = `funhost_token=${jwt.sign({ sub: "u1" }, SECRET)}`;

async function setup() {
  const server = http.createServer((req, res) => res.end("ok"));
  const hub = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  return { port: server.address().port, close() { hub.close(); server.close(); } };
}
function client(port, withCookie) {
  const ws = new WebSocket(`ws://localhost:${port}/ws/greetings-wall`, { headers: withCookie ? { cookie } : {} });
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
async function room(s, settings) {
  const host = client(s.port, true); await host.opened;
  host.send({ t: "host", settings });
  const r = await host.wait((m) => m.t === "room");
  return { host, id: r.id };
}
async function guest(s, id, name, extra) {
  const g = client(s.port); await g.opened;
  g.send({ t: "join", room: id, name, ...extra });
  await g.wait((m) => m.t === "joined");
  return g;
}

test("settings are cleaned and moderation is on by default", () => {
  const s = game.cleanSettings({ theme: "evil", ttl: 7, custom: { bg: "red", accent: "#112233" } });
  assert.equal(s.theme, "classic"); assert.equal(s.moderation, true); assert.equal(s.ttl, 0);
  assert.equal(s.custom.bg, "#16161d"); assert.equal(s.custom.accent, "#112233");
});

test("greeting waits for approval, then shows on screen and can be removed", async () => {
  const s = await setup();
  try {
    const { host, id } = await room(s, { theme: "newyear" });
    const g = await guest(s, id, "Оля");
    g.send({ t: "greet", name: "Оля", text: "<b>Вітаю</b> всіх!" });
    const st = await host.wait((m) => m.t === "state" && m.pending.length === 1);
    assert.equal(st.settings.theme, "newyear");
    assert.equal(st.pending[0].text, "b Вітаю /b всіх!"); // кутові дужки прибрано
    assert.equal(st.shown.length, 0);
    const mid = st.pending[0].id;
    host.send({ t: "approve", id: mid, text: "Вітаю всіх!" });
    const st2 = await host.wait((m) => m.t === "state" && m.shown.length === 1);
    assert.equal(st2.shown[0].text, "Вітаю всіх!"); assert.equal(st2.pending.length, 0);
    host.send({ t: "remove", id: mid });
    const st3 = await host.wait((m) => m.t === "state" && m.shown.length === 0 && m.recent.length === 1);
    assert.equal(st3.recent[0].status, "removed");
    g.close(); host.close();
  } finally { s.close(); }
});

test("guest is rate limited and moderation can be switched off", async () => {
  const s = await setup();
  try {
    const { host, id } = await room(s, { moderation: false });
    const g = await guest(s, id, "Іра");
    g.send({ t: "greet", text: "Перше" });
    await host.wait((m) => m.t === "state" && m.shown.length === 1);
    g.send({ t: "greet", text: "Друге" });
    const me = await g.wait((m) => m.t === "me" && m.note);
    assert.match(me.note, /Зачекай/);
    g.close(); host.close();
  } finally { s.close(); }
});

test("only a remote with the right key can moderate", async () => {
  const s = await setup();
  try {
    const { host, id } = await room(s);
    const st = await host.wait((m) => m.t === "state" && m.rk);
    const g = await guest(s, id, "Гість");
    g.send({ t: "greet", text: "Привіт" });
    const p = await host.wait((m) => m.t === "state" && m.pending.length === 1);
    const fake = await guest(s, id, "Пульт", { rk: "wrong" });
    fake.send({ t: "approve", id: p.pending[0].id });
    await new Promise((r) => setTimeout(r, 250));
    const still = await host.wait((m) => m.t === "state" && m.pending.length === 1);
    assert.equal(still.shown.length, 0);
    const remote = await guest(s, id, "Пульт", { rk: st.rk });
    const mine = await remote.wait((m) => m.t === "me" && m.mod);
    assert.ok(mine.pending.length >= 1);
    remote.send({ t: "approve", id: p.pending[0].id });
    await host.wait((m) => m.t === "state" && m.shown.length === 1);
    [g, fake, remote, host].forEach((c) => c.close());
  } finally { s.close(); }
});

test("approved greetings queue up and appear on screen one by one", async () => {
  const s = await setup();
  try {
    const { host, id } = await room(s);
    const gs = [];
    for (const n of ["А", "Б", "В"]) { const g = await guest(s, id, n); g.send({ t: "greet", text: "Привіт від " + n }); gs.push(g); }
    const p = await host.wait((m) => m.t === "state" && m.pending.length === 3);
    for (const x of p.pending) host.send({ t: "approve", id: x.id });
    const first = await host.wait((m) => m.t === "state" && m.shown.length === 1 && m.queued.length === 2);
    assert.equal(first.pending.length, 0);
    const all = await host.wait((m) => m.t === "state" && m.shown.length === 3, 9000);
    assert.equal(all.queued.length, 0);
    gs.forEach((g) => g.close()); host.close();
  } finally { s.close(); }
});

test("guest avatar: random emoji by default, photo is validated and served until it expires", async () => {
  const s = await setup();
  try {
    const { host, id } = await room(s, { moderation: false });
    const g = await guest(s, id, "Фото");
    const me0 = await g.wait((m) => m.t === "me");
    assert.ok(game.EMOJIS.includes(me0.emoji));
    const jpeg = "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 1)]).toString("base64");
    g.send({ t: "avatar", emoji: "🦊", photo: "data:image/png;base64,AAAA" });
    await new Promise((r) => setTimeout(r, 200));
    g.send({ t: "greet", text: "без фото" });
    const a = await host.wait((m) => m.t === "state" && m.shown.length === 1);
    assert.equal(a.shown[0].emoji, "🦊"); assert.equal(a.shown[0].photo, null);
    await new Promise((r) => setTimeout(r, 1600));
    g.send({ t: "avatar", photo: jpeg });
    await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 7100));
    g.send({ t: "greet", text: "з фото" });
    const b = await host.wait((m) => m.t === "state" && m.shown.length === 2, 6000);
    const pid = b.shown[1].photo; assert.ok(pid);
    assert.ok(game.getPhoto(b.room || id, pid) || game.getPhoto(id, pid));
    assert.equal(game.getPhoto(id, "nope"), null);
    g.close(); host.close();
  } finally { s.close(); }
});
