const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { createApp } = require("../src/app");
const { attachGames } = require("../src/games/registry");
const { verifyInitData, signPult, createRemoteUser, pultUrl } = require("../src/lib/telegramApp");
const { createPultManager } = require("../src/lib/telegramPult");

const SECRET = "x".repeat(40), BOT = "123:test-token";

// Підписує дані так само, як це робить Telegram.
function initData(id, { at = Date.now(), token = BOT } = {}) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(at / 1000)), query_id: "q", user: JSON.stringify({ id, first_name: "Оля & Ко" }) });
  const check = [...p].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const key = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  p.set("hash", crypto.createHmac("sha256", key).update(check).digest("hex"));
  return p.toString();
}
const makeUsers = () => [
  { id: "u1", status: "ACTIVE", telegramChatId: "777", emailVerifiedAt: new Date() },
  { id: "u2", status: "ACTIVE", telegramChatId: "888", emailVerifiedAt: new Date() },
];
const fakePrisma = (users) => ({ user: {
  findUnique: async ({ where }) => { const [k, v] = Object.entries(where)[0]; if (v === undefined) throw new Error("порожній запит"); return users.find((u) => u[k] === v) || null; },
  update: async ({ where, data }) => Object.assign(users.find((u) => u.id === where.id), data),
}, subscription: { findMany: async () => [] } });

function client(port, path, headers = {}) {
  const ws = new WebSocket(`ws://localhost:${port}${path}`, { headers }), seen = [], waiting = [];
  ws.on("message", (d) => { const m = JSON.parse(d); const i = waiting.findIndex((w) => w.pred(m)); if (i >= 0) waiting.splice(i, 1)[0].resolve(m); else seen.push(m); });
  return {
    opened: new Promise((r) => ws.on("open", r)), send: (o) => ws.send(JSON.stringify(o)), close: () => ws.terminate(),
    wait: (pred) => { const i = seen.findIndex(pred); if (i >= 0) return Promise.resolve(seen.splice(0, i + 1).pop()); seen.length = 0; return new Promise((resolve, reject) => { waiting.push({ pred, resolve }); setTimeout(() => reject(new Error("timeout")), 3000).unref(); }); },
  };
}
async function setup() {
  const users = makeUsers(), prisma = fakePrisma(users);
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", telegramToken: BOT, telegramApi: "http://127.0.0.1:9", staticDir: path.join(__dirname, "..", "..", "frontend", "public") });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port, conns = [];
  const hub = attachGames(server, { jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost: async () => true, services: { prisma: { ceremony: { findFirst: async () => ({ nominations: [{ winner: 0 }] }) } } }, remoteUser: createRemoteUser({ prisma, jwtSecret: SECRET }) });
  app.locals.gameHub = hub;
  const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;
  return {
    port, hub, users, cookie,
    async open(path, headers) { const c = client(port, path, headers); conns.push(c); await c.opened; return c; },
    async host(game, id = "u1", extra) { const c = await this.open(`/ws/${game}`, { cookie: cookie(id) }); c.send({ t: "host", ...extra }); c.room = (await c.wait((m) => m.t === "room")).id; return c; },
    session: (body) => fetch(`http://localhost:${port}/api/telegram/app/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    close() { conns.forEach((c) => c.close()); hub.close(); app.locals.monitor.stop?.(); server.closeAllConnections(); server.close(); },
  };
}

test("пульт: приймає лише свіжі дані, підписані ключем нашого бота", () => {
  assert.deepEqual(verifyInitData(initData(777), BOT), { id: "777" });
  assert.equal(verifyInitData(initData(777, { token: "999:other" }), BOT), null, "чужий бот");
  assert.equal(verifyInitData(initData(777).replace("777", "888"), BOT), null, "підмінений користувач");
  assert.equal(verifyInitData(initData(777, { at: Date.now() - 25 * 3600 * 1000 }), BOT), null, "застаріле");
  assert.equal(verifyInitData(initData(777), ""), null, "бота не налаштовано");
  for (const bad of ["", "hash=1", undefined, {}, "x".repeat(9000)]) assert.equal(verifyInitData(bad, BOT), null);
});

test("пульт: вхід показує лише свої ігри, ключ не підходить для сайту", async () => {
  const s = await setup();
  try {
    const mine = await s.host("loud-races"), other = await s.host("loud-races", "u2");
    assert.equal((await s.session({ initData: "x" })).status, 401);
    const un = await s.session({ initData: initData(555) });
    assert.equal(un.status, 403); assert.equal((await un.json()).code, "unlinked");
    const r = await (await s.session({ initData: initData(777) })).json();
    assert.deepEqual(r.rooms, [{ game: "loud-races", name: "Гучні перегони", room: mine.room, laptop: true }]);
    assert.equal(r.access.title, "Активної підписки немає");

    const asCookie = await fetch(`http://localhost:${s.port}/api/telegram/status`, { headers: { cookie: `funhost_token=${r.token}` } });
    assert.equal(asCookie.status, 401);

    const remote = await s.open("/ws/loud-races");
    remote.send({ t: "remote", room: other.room, token: r.token });
    assert.equal((await remote.wait((m) => m.t === "err")).code, "gone", "чужу гру відкрити не можна");
    for (const token of ["", "x", jwt.sign({ sub: "u1" }, SECRET)]) { remote.send({ t: "remote", room: mine.room, token }); assert.equal((await remote.wait((m) => m.t === "err")).code, "auth"); }
    remote.send({ t: "bot" }); // без входу команди не діють
    remote.send({ t: "remote", room: mine.room, token: r.token });
    assert.equal((await remote.wait((m) => m.t === "state")).s.players.length, 0);
  } finally { s.close(); }
});

test("пульт: веде гру разом із ноутбуком, передає команди сторінці й повертається після обриву", async () => {
  const s = await setup();
  try {
    const host = await s.host("loud-races"), token = signPult(s.users[0], SECRET);
    host.send({ t: "ui", ui: { theme: "newyear" } });
    let remote = await s.open("/ws/loud-races");
    remote.send({ t: "remote", room: host.room, token });
    assert.equal((await remote.wait((m) => m.t === "state" && m.ui)).ui.theme, "newyear");
    remote.send({ t: "ping" }); await remote.wait((m) => m.t === "pong");
    remote.send({ t: "bot" }); await host.wait((m) => m.t === "state" && m.players.length === 1);
    remote.send({ t: "start" }); await host.wait((m) => m.t === "state" && m.phase === "countdown");
    remote.send({ t: "cmd", do: "theme", v: "default" });
    assert.deepEqual(await host.wait((m) => m.t === "cmd"), { t: "cmd", do: "theme", v: "default" });

    remote.close(); // телефон заблоковано: гра йде далі, а після повернення пульт бачить поточний стан
    host.send({ t: "reset" }); await host.wait((m) => m.t === "state" && m.phase === "lobby");
    remote = await s.open("/ws/loud-races");
    remote.send({ t: "remote", room: host.room, token });
    const back = await remote.wait((m) => m.t === "state");
    assert.equal(back.s.phase, "lobby"); assert.equal(back.laptop, true);
    host.close(); await remote.wait((m) => m.t === "state" && m.laptop === false);
    remote.send({ t: "start" }); await remote.wait((m) => m.t === "state" && m.s.phase === "countdown");
  } finally { s.close(); }
});

test("пульт: зміна налаштувань збільшує rset, гість не може видати себе за пульт", async () => {
  const s = await setup();
  try {
    const host = await s.host("greetings-wall"), remote = await s.open("/ws/greetings-wall"), guest = await s.open("/ws/greetings-wall");
    remote.send({ t: "remote", room: host.room, token: signPult(s.users[0], SECRET) });
    await remote.wait((m) => m.t === "state");
    remote.send({ t: "settings", settings: { moderation: false } });
    const st = await host.wait((m) => m.t === "state" && m.rset === 1);
    assert.equal(st.settings.moderation, false);
    guest.send({ t: "join", room: host.room, name: "Оля" }); await guest.wait((m) => m.t === "joined");
    guest.send({ t: "settings", settings: { moderation: true } }); guest.send({ t: "cmd", do: "sound" });
    guest.send({ t: "greet", text: "Вітаю!" });
    const after = await host.wait((m) => m.t === "state" && m.shown.length === 1);
    assert.equal(after.settings.moderation, false); assert.equal(after.rset, 1);
  } finally { s.close(); }
});

test("пульт: працює для церемонії, а після відвʼязування Telegram одразу закривається", async () => {
  const s = await setup();
  try {
    const host = await s.host("ceremony", "u1", { ceremony: "c1" }), remote = await s.open("/ws/ceremony"), token = signPult(s.users[0], SECRET);
    remote.send({ t: "remote", room: host.room, token });
    await remote.wait((m) => m.t === "state");
    remote.send({ t: "cmd", do: "next" }); await host.wait((m) => m.t === "cmd" && m.do === "next");
    const r = await fetch(`http://localhost:${s.port}/api/telegram/unlink`, { method: "POST", headers: { cookie: s.cookie("u1") } });
    assert.equal(r.status, 200);
    assert.equal((await remote.wait((m) => m.t === "err")).code, "gone");
    remote.send({ t: "remote", room: host.room, token });
    assert.equal((await remote.wait((m) => m.t === "err")).code, "auth", "старий ключ більше не діє");
  } finally { s.close(); }
});

test("бот: кнопка пульта є для всіх ігор і лише за https; сторінку /tg/ можна вбудувати тільки в Telegram", async () => {
  assert.equal(pultUrl("http://localhost:5173", "123456"), null);
  assert.equal(pultUrl("https://funhost.app/", "123456"), "https://funhost.app/tg/index.html?room=123456");
  const sent = [], bot = { enabled: true, sendMessage: async (chat, text, extra) => { sent.push([text, extra?.reply_markup.inline_keyboard]); } };
  const pult = createPultManager({ bot, gameHub: { get: () => undefined }, frontendUrl: "https://funhost.app", findUserIdByChat: async () => "u1" });
  await pult.notifyRoomCreated("ceremony", "111111", "u1", "777");
  await pult.notifyRoomCreated("photo-tree", "222222", "u1", "777");
  await pult.notifyRoomFinished("ceremony", "111111", "u1", "777");
  pult.close();
  assert.match(sent[0][0], /Церемонія нагородження/);
  assert.deepEqual(sent[0][1].map((r) => Object.keys(r[0])[1]), ["web_app"]);
  assert.deepEqual(sent[1][1].map((r) => Object.keys(r[0])[1]), ["web_app", "callback_data"]);
  assert.match(sent[2][0], /Церемонія нагородження.*завершено/);
  const s = await setup();
  try {
    const r = await fetch(`http://localhost:${s.port}/tg/index.html`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-frame-options"), null);
    assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'self' https:\/\/web\.telegram\.org/);
    assert.ok((await fetch(`http://localhost:${s.port}/games/loud-races/host.html`)).headers.get("x-frame-options"));
  } finally { s.close(); }
});
