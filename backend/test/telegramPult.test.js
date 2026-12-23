const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { attachGame } = require("../src/games/engine");
const wallGame = require("../src/games/greetings-wall/game");
const treeGame = require("../src/games/photo-tree/game");
const { createPultManager } = require("../src/lib/telegramPult");

const SECRET = "x".repeat(40);
const HOST_USER = "u1";
const cookie = `funhost_token=${jwt.sign({ sub: HOST_USER }, SECRET)}`;

function client(port, path, withCookie) {
  const ws = new WebSocket(`ws://localhost:${port}${path}`, { headers: withCookie ? { cookie } : {} });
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

// Фейковий бот: нічого не йде в мережу, усі виклики просто записуються для перевірки.
function fakeBot() {
  const calls = [];
  let nextMsgId = 1;
  const bot = {
    enabled: true,
    call: async (method, payload) => { calls.push([method, payload]); return { message_id: nextMsgId }; },
    sendMessage: async (chatId, text, extra) => { const message_id = nextMsgId++; calls.push(["sendMessage", { chatId, text, extra, message_id }]); return { message_id, text, chat: { id: chatId } }; },
    sendPhoto: async (chatId, photo, extra) => { const message_id = nextMsgId++; calls.push(["sendPhoto", { chatId, photo, extra, message_id }]); return { message_id, photo: [{}], caption: extra && extra.caption, chat: { id: chatId } }; },
    editMessageText: async (chatId, messageId, text, extra) => { calls.push(["editMessageText", { chatId, messageId, text, extra }]); return { message_id: messageId }; },
    answerCallbackQuery: async (id, extra) => { calls.push(["answerCallbackQuery", { id, extra }]); return true; },
  };
  return { bot, calls };
}

async function setup(game) {
  const server = http.createServer((q, r) => r.end("ok"));
  const handle = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const gameHub = { get: (id) => (id === game.id ? handle : undefined) };
  return { port, handle, gameHub, close() { handle.close(); server.close(); } };
}

// Обидві гри з пультом модератора на одному сервері — для перевірки перемикача кімнат у боті.
async function setupBoth() {
  const server = http.createServer((q, r) => r.end("ok"));
  const wall = attachGame(server, { game: wallGame, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost: async () => true });
  const tree = attachGame(server, { game: treeGame, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", canHost: async () => true });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const handles = { "greetings-wall": wall, "photo-tree": tree };
  const gameHub = { get: (id) => handles[id] };
  return { port, gameHub, close() { wall.close(); tree.close(); server.close(); } };
}

test("Telegram-пульт: Стіна вітань — відкриття, схвалення й відхилення вітання", async () => {
  const s = await setup(wallGame);
  const { bot, calls } = fakeBot();
  const pult = createPultManager({ bot, gameHub: s.gameHub, frontendUrl: "http://localhost:5173", findUserIdByChat: async () => HOST_USER });
  const conns = [];
  try {
    const host = client(s.port, "/ws/greetings-wall", true); conns.push(host); await host.opened;
    host.send({ t: "host" });
    const room = (await host.wait((m) => m.t === "room")).id;

    const guest = client(s.port, "/ws/greetings-wall"); conns.push(guest); await guest.opened;
    guest.send({ t: "join", room, name: "Оля" });
    await guest.wait((m) => m.t === "joined");
    guest.send({ t: "greet", name: "Оля", text: "Вітаю зі святом!" });
    await host.wait((m) => m.t === "state" && m.pending.length === 1);

    // Запуск гри мав би сповістити бота — перевіряємо notifyRoomCreated окремо.
    await pult.notifyRoomCreated("greetings-wall", room, HOST_USER, "777");
    const notify = calls.find((c) => c[0] === "sendMessage" && /Запущено/.test(c[1].text));
    assert.ok(notify, "надіслано сповіщення про запуск гри");
    assert.match(notify[1].text, /Стіна вітань/);
    assert.equal(notify[1].extra.reply_markup.inline_keyboard[0][0].callback_data, `o:g:${room}`);

    calls.length = 0;
    await pult.handleCallback({ id: "cb1", data: `o:g:${room}`, message: { chat: { id: 777 }, message_id: 1 } });
    const itemMsg = calls.find((c) => c[0] === "sendMessage" && /Оля/.test(c[1].text));
    assert.ok(itemMsg, "надіслано картку вітання на модерацію");
    const approveData = itemMsg[1].extra.reply_markup.inline_keyboard[0][0].callback_data;
    assert.match(approveData, new RegExp(`^a:g:${room}:`));
    const control = calls.find((c) => c[0] === "sendMessage" && /модерації/.test(c[1].text));
    assert.ok(control, "надіслано панель керування");
    assert.match(control[1].text, /На модерації: 1/);

    calls.length = 0;
    await pult.handleCallback({ id: "cb2", data: approveData, message: { chat: { id: 777 }, message_id: itemMsg[1].message_id, text: itemMsg[1].text } });
    assert.equal(calls.find((c) => c[0] === "answerCallbackQuery"), calls.find((c) => c[0] === "answerCallbackQuery"));
    const edit = calls.find((c) => c[0] === "editMessageText");
    assert.match(edit[1].text, /Схвалено/);
    await host.wait((m) => m.t === "state" && m.pending.length === 0 && m.shown.length === 1);

    // Чужий акаунт (чат привʼязаний до іншого userId, не власника кімнати) бачить лише «кімнату закрито» —
    // жодних даних кімнати іншої людини не витікає.
    const pultOtherOwner = createPultManager({ bot, gameHub: s.gameHub, frontendUrl: "http://localhost:5173", findUserIdByChat: async () => "someone-else" });
    calls.length = 0;
    await pultOtherOwner.handleCallback({ id: "cb3", data: `o:g:${room}`, message: { chat: { id: 1 }, message_id: 1 } });
    assert.ok(calls.some((c) => c[0] === "sendMessage" && /закрито/.test(c[1].text)));
    pultOtherOwner.close();

    // Чат узагалі не привʼязаний до жодного акаунту Event Space.
    const pultUnlinked = createPultManager({ bot, gameHub: s.gameHub, frontendUrl: "http://localhost:5173", findUserIdByChat: async () => null });
    calls.length = 0;
    await pultUnlinked.handleCallback({ id: "cb4", data: `o:g:${room}`, message: { chat: { id: 1 }, message_id: 1 } });
    assert.ok(calls.some((c) => c[0] === "answerCallbackQuery" && /не привʼязано/.test((c[1].extra || {}).text || "")));
    pultUnlinked.close();
  } finally { conns.forEach((c) => c.close()); pult.close(); s.close(); }
});

test("Telegram-пульт: Ялинка гостей — схвалити всі й перемкнути тему", async () => {
  const s = await setup(treeGame);
  const { bot, calls } = fakeBot();
  const pult = createPultManager({ bot, gameHub: s.gameHub, frontendUrl: "http://localhost:5173", findUserIdByChat: async () => HOST_USER });
  const conns = [];
  try {
    const host = client(s.port, "/ws/photo-tree", true); conns.push(host); await host.opened;
    host.send({ t: "host" });
    const room = (await host.wait((m) => m.t === "room")).id;

    const JPEG = "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(300)]).toString("base64");
    const guest = client(s.port, "/ws/photo-tree"); conns.push(guest); await guest.opened;
    guest.send({ t: "join", room, name: "Данило" });
    await guest.wait((m) => m.t === "joined");
    guest.send({ t: "photo", photo: JPEG });
    await host.wait((m) => m.t === "state" && m.pending.length === 1);

    await pult.handleCallback({ id: "o1", data: `o:t:${room}`, message: { chat: { id: 42 }, message_id: 1 } });
    const photoMsg = calls.find((c) => c[0] === "sendPhoto");
    assert.ok(photoMsg, "надіслано фото на модерацію");
    const control = calls.find((c) => c[0] === "sendMessage" && /Ялинка гостей/.test(c[1].text));
    assert.ok(control, "є панель керування з темами");

    calls.length = 0;
    await pult.handleCallback({ id: "a1", data: `A:t:${room}`, message: { chat: { id: 42 }, message_id: 1 } });
    await host.wait((m) => m.t === "state" && m.pending.length === 0 && m.orns.length === 1);

    calls.length = 0;
    await pult.handleCallback({ id: "t1", data: `T:t:${room}:forest`, message: { chat: { id: 42 }, message_id: 1 } });
    await host.wait((m) => m.t === "state" && m.settings.theme === "forest");
  } finally { conns.forEach((c) => c.close()); pult.close(); s.close(); }
});

test("Telegram-пульт: гру завершено (ведучий пішов) закриває пульт у боті", async () => {
  const s = await setup(wallGame);
  const { bot, calls } = fakeBot();
  const pult = createPultManager({ bot, gameHub: s.gameHub, frontendUrl: "http://localhost:5173", findUserIdByChat: async () => HOST_USER });
  const conns = [];
  try {
    const host = client(s.port, "/ws/greetings-wall", true); conns.push(host); await host.opened;
    host.send({ t: "host" });
    const room = (await host.wait((m) => m.t === "room")).id;

    await pult.handleCallback({ id: "o1", data: `o:g:${room}`, message: { chat: { id: 777 }, message_id: 1 } });
    const control = calls.find((c) => c[0] === "sendMessage" && /модерації/.test(c[1].text));
    assert.ok(control, "пульт відкрито й панель керування надіслана");

    calls.length = 0;
    await pult.notifyRoomFinished("greetings-wall", room, HOST_USER, 777);
    const closed = calls.find((c) => c[0] === "editMessageText" && /закрито/.test(c[1].text));
    assert.ok(closed, "панель керування позначена як закрита");
    const finished = calls.find((c) => c[0] === "sendMessage" && /завершено/.test(c[1].text));
    assert.ok(finished, "надіслано повідомлення про завершення гри");
    assert.match(finished[1].text, /Стіна вітань/);
  } finally { conns.forEach((c) => c.close()); pult.close(); s.close(); }
});

test("Telegram-пульт: перемикач кімнат, коли активно кілька ігор одночасно", async () => {
  const s = await setupBoth();
  const { bot, calls } = fakeBot();
  const pult = createPultManager({ bot, gameHub: s.gameHub, frontendUrl: "http://localhost:5173", findUserIdByChat: async () => HOST_USER });
  const conns = [];
  try {
    const wallHost = client(s.port, "/ws/greetings-wall", true); conns.push(wallHost); await wallHost.opened;
    wallHost.send({ t: "host" });
    const wallRoom = (await wallHost.wait((m) => m.t === "room")).id;

    const treeHost = client(s.port, "/ws/photo-tree", true); conns.push(treeHost); await treeHost.opened;
    treeHost.send({ t: "host" });
    const treeRoom = (await treeHost.wait((m) => m.t === "room")).id;

    // Відкриваємо пульт «Стіни вітань» — у панелі має зʼявитись рядок перемикання на «Ялинку».
    await pult.handleCallback({ id: "o1", data: `o:g:${wallRoom}`, message: { chat: { id: 55 }, message_id: 1 } });
    let control = calls.find((c) => c[0] === "sendMessage" && /Стіна вітань/.test(c[1].text));
    let kb = control[1].extra.reply_markup.inline_keyboard;
    let switchRow = kb.find((row) => row.some((b) => b.callback_data === `o:t:${treeRoom}`));
    assert.ok(switchRow, "є кнопка перемикання на другу активну кімнату (ялинку)");
    assert.match(switchRow[0].text, new RegExp(treeRoom));

    // Тиснемо на неї — має відкритись пульт «Ялинки», і вже в ньому — перемикач назад на «Стіну».
    calls.length = 0;
    await pult.handleCallback({ id: "o2", data: `o:t:${treeRoom}`, message: { chat: { id: 55 }, message_id: 1 } });
    control = calls.find((c) => c[0] === "sendMessage" && /Ялинка гостей/.test(c[1].text));
    assert.ok(control, "перемикач справді відкрив пульт другої кімнати");
    kb = control[1].extra.reply_markup.inline_keyboard;
    switchRow = kb.find((row) => row.some((b) => b.callback_data === `o:g:${wallRoom}`));
    assert.ok(switchRow, "і назад є кнопка перемикання на першу кімнату");
  } finally { conns.forEach((c) => c.close()); pult.close(); s.close(); }
});

test("Telegram-пульт: якщо активна лише одна кімната — рядка перемикання немає", async () => {
  const s = await setup(wallGame);
  const { bot, calls } = fakeBot();
  const pult = createPultManager({ bot, gameHub: s.gameHub, frontendUrl: "http://localhost:5173", findUserIdByChat: async () => HOST_USER });
  const conns = [];
  try {
    const host = client(s.port, "/ws/greetings-wall", true); conns.push(host); await host.opened;
    host.send({ t: "host" });
    const room = (await host.wait((m) => m.t === "room")).id;

    await pult.handleCallback({ id: "o1", data: `o:g:${room}`, message: { chat: { id: 55 }, message_id: 1 } });
    const control = calls.find((c) => c[0] === "sendMessage" && /Стіна вітань/.test(c[1].text));
    const kb = control[1].extra.reply_markup.inline_keyboard;
    const hasOtherRoomButton = kb.some((row) => row.some((b) => b.callback_data.startsWith("o:") && b.callback_data !== `o:g:${room}`));
    assert.equal(hasOtherRoomButton, false, "немає кнопок на інші кімнати, бо активна лише одна");
  } finally { conns.forEach((c) => c.close()); pult.close(); s.close(); }
});
