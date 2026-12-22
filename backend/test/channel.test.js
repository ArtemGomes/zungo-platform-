const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { toHtml, plainLength, navKeyboard, parseChannelRef } = require("../src/lib/channel");
const { POSTS, NAV_TEXT } = require("../src/lib/channelSeed");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;
const JPEG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString("base64");

function fakePrisma() {
  const users = [{ id: "admin", email: "boss@x.com", emailVerifiedAt: new Date(), telegramChatId: "777" }, { id: "guest", email: "a@x.com", emailVerifiedAt: new Date(), telegramChatId: "888" }];
  let channel = null, posts = [], n = 0;
  return {
    user: { findUnique: async ({ where }) => users.find((u) => Object.entries(where).every(([k, v]) => u[k] === v)) ?? null },
    telegramChannel: {
      findUnique: async () => channel && structuredClone(channel),
      upsert: async ({ create }) => structuredClone(channel ||= { chatId: null, title: "", username: "", navMessageId: null, navSig: "", ...create }),
      update: async ({ data }) => Object.assign(channel, structuredClone(data)),
    },
    channelPost: {
      createMany: async ({ data }) => { posts.push(...data.map((p) => ({ messageId: null, publishedSig: "", publishedImage: "", photo: null, ...p }))); },
      findMany: async () => posts.map((p) => ({ ...p })),
      findUnique: async ({ where }) => { const p = posts.find((x) => x.id === where.id); return p ? { ...p } : null; },
      create: async ({ data }) => { const p = { id: `new${++n}`, messageId: null, publishedSig: "", publishedImage: "", photo: null, ...data }; posts.push(p); return p; },
      update: async ({ where, data }) => Object.assign(posts.find((x) => x.id === where.id), data),
      updateMany: async ({ data }) => { posts.forEach((p) => Object.assign(p, data)); },
      delete: async ({ where }) => { posts = posts.filter((p) => p.id !== where.id); },
    },
  };
}

// Несправжній Telegram: приймає ті самі HTTP-запити (зокрема multipart із фото) і пам'ятає канал.
async function fakeTelegram() {
  const calls = [], messages = new Map();
  const state = { rights: { status: "administrator", can_post_messages: true, can_edit_messages: true }, next: null };
  let id = 10;
  const server = http.createServer(async (req, res) => {
    const method = req.url.split("/").pop();
    const body = await new Response(req, { headers: { "content-type": req.headers["content-type"] } })[/multipart/.test(req.headers["content-type"]) ? "formData" : "json"]();
    const p = body instanceof FormData ? Object.fromEntries(body) : body;
    calls.push([method, p]);
    const ok = (result) => res.end(JSON.stringify({ ok: true, result }));
    const no = (description, parameters) => { res.statusCode = 400; res.end(JSON.stringify({ ok: false, description, parameters })); };
    if (state.next) { const f = state.next; state.next = null; return no(...f); }
    if (method === "getMe") return ok({ id: 5, username: "funhost_bot" });
    if (method === "getChat") return ok({ id: -1001234567890, type: "channel", title: "FunHost ігри" });
    if (method === "getChatMember") return ok(state.rights);
    if (/^send/.test(method)) { messages.set(++id, p); return ok({ message_id: id }); }
    if (/^edit/.test(method)) { if (!messages.has(Number(p.message_id))) return no("Bad Request: message to edit not found"); messages.set(Number(p.message_id), p); return ok({ message_id: Number(p.message_id) }); }
    if (method === "deleteMessage") messages.delete(p.message_id);
    ok(true);
  });
  await new Promise((r) => server.listen(0, r));
  return { calls, messages, state, url: `http://localhost:${server.address().port}`, close: () => server.close() };
}

async function start() {
  const tg = await fakeTelegram();
  const app = createApp({ prisma: fakePrisma(), mailer: {}, jwtSecret: SECRET, frontendUrl: "https://funhost.app", admins: ["boss@x.com"], telegramToken: "1:t", telegramApi: tg.url, telegramWebhookSecret: "hook" });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const call = async (path, method = "GET", data, ck = cookie("admin"), headers = {}) => {
    const res = await fetch(base + (path.startsWith("/api") ? path : `/api/admin/channel${path}`), { method, headers: { cookie: ck, ...(data ? { "content-type": "application/json" } : {}), ...headers }, body: data && JSON.stringify(data) });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  return { tg, call, close: () => { server.closeAllConnections(); server.close(); tg.close(); } };
}

test("channel: markup is escaped, lengths ignore markup", () => {
  assert.equal(toHtml('**Ціна** <b>&</b> [сайт](https://a.b/?x=1&y=2)'), '<b>Ціна</b> &lt;b&gt;&amp;&lt;/b&gt; <a href="https://a.b/?x=1&amp;y=2">сайт</a>');
  assert.equal(toHtml("[x](javascript:alert(1))"), "[x](javascript:alert(1))");
  assert.equal(plainLength("**Ціна** [сайт](https://a.b)"), 9);
  for (const p of POSTS) assert.ok(plainLength(p.text) <= (p.image ? 1024 : 4096), p.id);
  for (const text of [NAV_TEXT, ...POSTS.map((p) => p.text)]) assert.doesNotMatch(toHtml(text), /\*\*|\]\(/, "у готових текстах не лишається сирої розмітки");
});

test("channel: references and keyboard rows", () => {
  assert.equal(parseChannelRef("https://t.me/c/1234567890/5"), "-1001234567890");
  assert.equal(parseChannelRef("https://t.me/funhost_games/3"), "@funhost_games");
  assert.equal(parseChannelRef("https://t.me/+AbCdEf"), null);
  assert.equal(parseChannelRef("привіт"), null);
  const b = (id, half, postId = null) => ({ id, label: id, half, postId, url: postId ? "" : "https://a.b" });
  const rows = navKeyboard({ chatId: "-1001", username: "", nav: [b("1", true), b("2", true), b("3", true), b("4", false), b("5", false, "p"), b("6", false, "none")] }, [{ id: "p", messageId: 7 }]);
  assert.deepEqual(rows.map((r) => r.map((x) => x.text)), [["1", "2"], ["3"], ["4"], ["5"]]);
  assert.equal(rows[3][0].url, "https://t.me/c/1/7");
});

test("channel: admin only", async () => {
  const s = await start();
  try {
    assert.equal((await s.call("/", "GET", null, "")).status, 401);
    assert.equal((await s.call("/", "GET", null, cookie("guest"))).status, 403);
    assert.equal((await s.call("/posts/buy/publish", "POST", {}, cookie("guest"))).status, 403);
  } finally { s.close(); }
});

test("channel: connect, publish everything, edit in place, add and delete a post", async () => {
  const s = await start();
  const { tg, call } = s;
  try {
    let r = await call("/");
    assert.equal(r.json.posts.length, 13); assert.equal(r.json.channel, null);
    assert.equal((await call("/posts/buy/publish", "POST", {})).status, 409);

    tg.state.rights = { status: "administrator", can_post_messages: true, can_edit_messages: false };
    r = await call("/connect", "POST", { ref: "https://t.me/c/1234567890/2" });
    assert.equal(r.status, 409); assert.match(r.json.error, /редагувати/);
    tg.state.rights.can_edit_messages = true;
    r = await call("/connect", "POST", { ref: "https://t.me/c/1234567890/2" });
    assert.equal(r.json.channel.title, "FunHost ігри");

    for (const p of r.json.posts) assert.equal((await call(`/posts/${p.id}/publish`, "POST", {})).status, 200);
    const photo = tg.calls.find((c) => c[0] === "sendPhoto")[1];
    assert.ok(photo.photo.size > 50_000, "обкладинка гри пішла файлом"); assert.equal(photo.chat_id, "-1001234567890");
    r = await call("/nav/publish", "POST", {});
    assert.equal(r.json.navState, "published"); assert.ok(r.json.posts.every((p) => p.state === "published"));
    const navId = tg.calls.find((c) => c[0] === "pinChatMessage")[1].message_id;
    const keys = () => tg.messages.get(navId).reply_markup.inline_keyboard.flat();
    assert.equal(keys().length, 14);
    assert.equal(keys().find((k) => /Як купити/.test(k.text)).url, r.json.posts.find((p) => p.id === "buy").url);

    // Подвійний клік і повторна публікація без змін нічого не дублюють.
    let before = tg.messages.size;
    await Promise.all([call("/posts/buy/publish", "POST", {}), call("/posts/buy/publish", "POST", {})]);
    assert.equal(tg.messages.size, before);

    // Зміна тексту редагує те саме повідомлення.
    const race = r.json.posts.find((p) => p.id === "game-loud-races");
    r = await call(`/posts/${race.id}`, "PUT", { ...race, text: "Новий текст" });
    assert.equal(r.json.posts.find((p) => p.id === race.id).state, "changed");
    r = await call(`/posts/${race.id}/publish`, "POST", {});
    assert.equal(r.json.posts.find((p) => p.id === race.id).url, race.url);
    assert.equal(tg.calls.at(-1)[0], "editMessageCaption"); assert.equal(tg.messages.size, before);
    // Своє фото замість обкладинки.
    await call(`/posts/${race.id}`, "PUT", { ...race, image: "upload", photo: JPEG });
    await call(`/posts/${race.id}/publish`, "POST", {});
    assert.equal(tg.calls.at(-1)[0], "editMessageMedia"); assert.equal(tg.calls.at(-1)[1].photo.size, 8);
    await call(`/posts/${race.id}`, "PUT", { ...race, image: "" });
    assert.equal((await call(`/posts/${race.id}/publish`, "POST", {})).status, 409);

    // Нова гра: кнопка стає після ігор і з'являється в закріпленому пості після публікації.
    r = await call("/posts", "POST", { section: "games", title: "Нова гра", text: "Опис", image: "" });
    const nav = r.json.nav.map((b) => b.label);
    assert.equal(nav[nav.indexOf("Нова гра") - 1], "🎖 Церемонія нагородження");
    assert.equal(keys().length, 14);
    const id = r.json.savedId;
    r = await call(`/posts/${id}/publish`, "POST", {});
    assert.equal(r.json.navState, "published"); assert.ok(keys().some((k) => k.text === "Нова гра"));

    r = await call(`/posts/${id}`, "DELETE");
    assert.ok(!keys().some((k) => k.text === "Нова гра")); assert.equal(r.json.posts.length, 13);

    // Перейменування кнопки: закріплений пост той самий.
    r = await call("/nav", "PUT", { navText: "Меню", nav: r.json.nav.map((b) => (b.postId === "buy" ? { ...b, label: "Купити" } : b)) });
    assert.equal(r.json.navState, "changed");
    await call("/nav/publish", "POST", {});
    assert.ok(keys().some((k) => k.text === "Купити")); assert.equal(tg.calls.filter((c) => c[0] === "pinChatMessage").length, 1);
    assert.equal((await call("/nav", "PUT", { navText: "Меню", nav: [{ id: "1", label: "x", postId: null, url: "javascript:alert(1)", half: false }] })).status, 400);

    // Навігацію видалили в Telegram: публікується й закріплюється нова.
    tg.messages.delete(navId);
    await call("/nav", "PUT", { navText: "Меню 2", nav: r.json.nav });
    await call("/nav/publish", "POST", {});
    assert.equal(tg.calls.filter((c) => c[0] === "pinChatMessage").length, 2);

    // Ліміт Telegram: чекаємо, скільки просять, і повторюємо.
    r = await call("/posts", "POST", { section: "other", title: "Ще", text: "Ще", image: "" });
    tg.state.next = ["Too Many Requests: retry after 1", { retry_after: 1 }];
    assert.equal((await call(`/posts/${r.json.savedId}/publish`, "POST", {})).status, 200);
    assert.equal((await call("/posts", "POST", { section: "games", title: "Довгий", text: "я".repeat(1025), image: "game:loud-races" })).status, 400);
  } finally { s.close(); }
});

test("channel: only a linked admin connects the channel by adding the bot", async () => {
  const s = await start();
  const add = (from) => s.call("/api/telegram/webhook", "POST", { my_chat_member: { chat: { id: -1001234567890, type: "channel" }, from: { id: from }, new_chat_member: { status: "administrator" } } }, "", { "x-telegram-bot-api-secret-token": "hook" });
  const wait = () => new Promise((r) => setTimeout(r, 200));
  try {
    await add(888); await wait();
    assert.equal((await s.call("/")).json.channel, null);
    await add(777); await wait();
    assert.equal((await s.call("/")).json.channel.title, "FunHost ігри");
  } finally { s.close(); }
});
