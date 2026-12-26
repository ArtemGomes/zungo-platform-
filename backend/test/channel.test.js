const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { postKeyboard, toHtml, plainLength, navKeyboard, parseChannelRef } = require("../src/lib/channel");
const { POSTS, SEEDS, NAV_TEXT, OLD_NAV_TEXT } = require("../src/lib/channelSeed");

// Перший текст «Як купити» другого каналу: лише «Гучні перегони».
const OLD_BUY = POSTS.find((p) => p.id === "buy").text.replace("У кожному тарифі всі ігри та помічники ведучого.", "Оберіть, на скільки вам потрібні «Гучні перегони»:");
const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;
const JPEG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString("base64");

function fakePrisma(seed = {}) {
  const users = [{ id: "admin", email: "boss@x.com", emailVerifiedAt: new Date(), telegramChatId: "777" }, { id: "guest", email: "a@x.com", emailVerifiedAt: new Date(), telegramChatId: "888" }];
  const channels = new Map([["main", seed.channel], ["races", seed.races]].filter((c) => c[1]).map(([id, c]) => [id, { id, ...c }]));
  let posts = (seed.posts || []).map((p) => ({ channelId: "main", ...p })), n = 0;
  const inChannel = (where) => (p) => p.channelId === where.channelId;
  return {
    user: { findUnique: async ({ where }) => users.find((u) => Object.entries(where).every(([k, v]) => u[k] === v)) ?? null,
      updateMany: async ({ where, data }) => users.filter((u) => u.telegramChatId === where.telegramChatId).forEach((u) => Object.assign(u, data)),
      update: async ({ where, data }) => Object.assign(users.find((u) => u.id === where.id), data) },
    telegramChannel: {
      findUnique: async ({ where }) => structuredClone(channels.get(where.id) ?? null),
      findFirst: async ({ where }) => structuredClone([...channels.values()].find((c) => c.chatId === where.chatId && c.id !== where.id.not) ?? null),
      upsert: async ({ where, create }) => { if (!channels.has(where.id)) channels.set(where.id, { chatId: null, title: "", username: "", navMessageId: null, navSig: "", ...structuredClone(create) }); return structuredClone(channels.get(where.id)); },
      update: async ({ where, data }) => Object.assign(channels.get(where.id), structuredClone(data)),
      updateMany: async ({ where, data }) => { const c = channels.get(where.id); if (c.seedVersion === where.seedVersion) Object.assign(c, structuredClone(data)); },
    },
    channelPost: {
      createMany: async ({ data }) => { posts.push(...data.map((p) => ({ channelId: "main", messageId: null, publishedSig: "", publishedImage: "", photo: null, ...p }))); },
      findMany: async ({ where }) => posts.filter(inChannel(where)).map((p) => ({ ...p })),
      findUnique: async ({ where }) => { const p = posts.find((x) => x.id === where.id); return p ? { ...p } : null; },
      create: async ({ data }) => { const p = { id: `new${++n}`, channelId: "main", messageId: null, publishedSig: "", publishedImage: "", photo: null, ...data }; posts.push(p); return p; },
      update: async ({ where, data }) => Object.assign(posts.find((x) => x.id === where.id), data),
      updateMany: async ({ where, data }) => { posts.filter(inChannel(where)).forEach((p) => Object.assign(p, data)); },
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
    if (method === "getChat") return String(p.chat_id) === "-1002222222222" ? ok({ id: -1002222222222, type: "channel", title: "Гучні перегони" }) : ok({ id: -1001234567890, type: "channel", title: "Event Space ігри" });
    if (method === "getChatMember") return ok(p.user_id === 5 ? state.rights : { status: state.member || "left" });
    if (/^send/.test(method)) { messages.set(++id, p); return ok({ message_id: id }); }
    if (/^edit/.test(method)) { if (!messages.has(Number(p.message_id))) return no("Bad Request: message to edit not found"); messages.set(Number(p.message_id), p); return ok({ message_id: Number(p.message_id) }); }
    if (method === "deleteMessage") messages.delete(p.message_id);
    if (method === "createChatInviteLink") return state.invites ? ok({ invite_link: "https://t.me/+Secret" }) : no("Bad Request: not enough rights to manage chat invite link");
    ok(true);
  });
  await new Promise((r) => server.listen(0, r));
  return { calls, messages, state, url: `http://localhost:${server.address().port}`, close: () => server.close() };
}

async function start(seed) {
  const tg = await fakeTelegram();
  const app = createApp({ prisma: fakePrisma(seed), mailer: {}, jwtSecret: SECRET, frontendUrl: "https://funhost.app", admins: ["boss@x.com"], telegramToken: "1:t", telegramApi: tg.url, telegramWebhookSecret: "hook" });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const call = async (path, method = "GET", data, ck = cookie("admin"), headers = {}) => {
    const res = await fetch(base + (path.startsWith("/api") ? path : `/api/admin/channel${path}`), { method, headers: { cookie: ck, ...(data ? { "content-type": "application/json" } : {}), ...headers }, body: data && JSON.stringify(data) });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  return { tg, call, base, close: () => { server.closeAllConnections(); server.close(); tg.close(); } };
}

test("channel: markup is escaped, lengths ignore markup", () => {
  assert.equal(toHtml('**Ціна** <b>&</b> [сайт](https://a.b/?x=1&y=2)'), '<b>Ціна</b> &lt;b&gt;&amp;&lt;/b&gt; <a href="https://a.b/?x=1&amp;y=2">сайт</a>');
  assert.equal(toHtml("[x](javascript:alert(1))"), "[x](javascript:alert(1))");
  assert.equal(plainLength("**Ціна** [сайт](https://a.b)"), 9);
  const all = Object.values(SEEDS);
  for (const p of all.flatMap((c) => c.posts)) assert.ok(plainLength(p.text) <= (p.image ? 1024 : 4096), p.id);
  for (const text of all.flatMap((c) => [c.navText, ...c.posts.map((p) => p.text)])) assert.doesNotMatch(toHtml(text), /\*\*|\]\(/, "у готових текстах не лишається сирої розмітки");
});

test("channel: references and keyboard rows", () => {
  assert.equal(parseChannelRef("https://t.me/c/1234567890/5"), "-1001234567890");
  assert.equal(parseChannelRef("https://t.me/funhost_games/3"), "@funhost_games");
  assert.equal(parseChannelRef("https://t.me/+AbCdEf"), null);
  assert.equal(parseChannelRef("привіт"), null);
  const b = (id, half, postId = null) => ({ id, label: id, half, postId, url: postId ? "" : "https://a.b" });
  const rows = navKeyboard({ chatId: "-1001", username: "", nav: [b("1", true), b("2", true), b("3", true), b("4", false), b("5", false, "p"), b("6", false, "none")] }, [{ id: "p", messageId: 7 }]);
  assert.deepEqual(rows.map((r) => r.map((x) => x.text)), [["1", "2"], ["3"], ["4"], ["5"]]);
  const head = (id) => ({ id, label: id, header: true, half: false, postId: null, url: "" });
  const grouped = navKeyboard({ chatId: "-1001", username: "", nav: [head("A"), b("1", true), head("Порожній"), b("x", false, "none"), head("B"), b("2", true), b("3", true)] }, []);
  assert.deepEqual(grouped.map((r) => r.map((x) => x.text)), [["A"], ["1"], ["B"], ["2", "3"]], "порожній підрозділ не показуємо");
  assert.equal(grouped[0][0].url, undefined); assert.ok(grouped[0][0].callback_data);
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
    assert.equal(r.json.posts.length, 16); assert.equal(r.json.channel, null);
    assert.equal((await call("/posts/buy/publish", "POST", {})).status, 409);

    tg.state.rights = { status: "administrator", can_post_messages: true, can_edit_messages: false };
    r = await call("/connect", "POST", { ref: "https://t.me/c/1234567890/2" });
    assert.equal(r.status, 409); assert.match(r.json.error, /редагувати/);
    tg.state.rights.can_edit_messages = true;
    r = await call("/connect", "POST", { ref: "https://t.me/c/1234567890/2" });
    assert.equal(r.json.channel.title, "Event Space ігри");

    // Як кнопка «Опублікувати все»: навігація, пости, ще раз навігація.
    await call("/nav/publish", "POST", {});
    for (const p of r.json.posts) assert.equal((await call(`/posts/${p.id}/publish`, "POST", { bulk: true })).status, 200);
    assert.equal(tg.calls.filter((c) => c[0] === "editMessageText").length, 0, "навігацію не смикаємо після кожного поста");
    const photo = tg.calls.find((c) => c[0] === "sendPhoto")[1];
    assert.ok(photo.photo.size > 50_000, "обкладинка гри пішла файлом"); assert.equal(photo.chat_id, "-1001234567890");
    assert.equal(tg.calls.filter((c) => c[0] === "sendPhoto").length, 16, "у кожного поста є картинка");
    for (const [, m] of tg.calls.filter((c) => c[0] === "sendPhoto")) assert.ok(JSON.parse(m.reply_markup).inline_keyboard[0][0].url.startsWith("https://"), "і кнопка");
    assert.equal(JSON.parse(photo.reply_markup).inline_keyboard[0][0].url, "https://funhost.app/demo/evening-quiz");
    const pinned = tg.calls.find((c) => c[0] === "pinChatMessage")[1].message_id;
    for (const [, m] of tg.calls.filter((c) => c[0] === "sendPhoto")) assert.deepEqual(JSON.parse(m.reply_markup).inline_keyboard.at(-1).at(-1), { text: "📌 Навігація", url: `https://t.me/c/1234567890/${pinned}` });
    assert.equal(JSON.parse(photo.reply_markup).inline_keyboard[0].length, 2, "поруч зі «Спробувати гру»");
    r = await call("/nav/publish", "POST", {});
    assert.equal(r.json.navState, "published"); assert.ok(r.json.posts.every((p) => p.state === "published"));
    const navId = tg.calls.find((c) => c[0] === "pinChatMessage")[1].message_id;
    const keys = () => tg.messages.get(navId).reply_markup.inline_keyboard.flat();
    assert.equal(keys().length, 17 + 5);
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
    assert.equal(tg.calls.at(-1)[0], "editMessageCaption"); assert.ok(tg.calls.at(-1)[1].reply_markup.inline_keyboard.length, "кнопка лишається після правки"); assert.equal(tg.messages.size, before);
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
    assert.equal(keys().length, 22);
    const id = r.json.savedId;
    r = await call(`/posts/${id}/publish`, "POST", {});
    assert.equal(r.json.navState, "published"); assert.ok(keys().some((k) => k.text === "Нова гра"));

    r = await call(`/posts/${id}`, "DELETE");
    assert.ok(!keys().some((k) => k.text === "Нова гра")); assert.equal(r.json.posts.length, 16);

    // Перейменування кнопки: закріплений пост той самий.
    r = await call("/nav", "PUT", { navText: "Меню", nav: r.json.nav.map((b) => (b.postId === "buy" ? { ...b, label: "Купити" } : b)) });
    assert.equal(r.json.navState, "changed");
    await call("/nav/publish", "POST", {});
    assert.ok(keys().some((k) => k.text === "Купити")); assert.equal(tg.calls.filter((c) => c[0] === "pinChatMessage").length, 1);
    assert.equal((await call("/nav", "PUT", { navText: "Меню", nav: [{ id: "1", label: "x", postId: null, url: "javascript:alert(1)", half: false }] })).status, 400);

    // Навігацію видалили в Telegram: публікується й закріплюється нова.
    tg.messages.delete(navId);
    await call("/nav", "PUT", { navText: "Меню 2", nav: r.json.nav });
    r = await call("/nav/publish", "POST", {});
    assert.equal(tg.calls.filter((c) => c[0] === "pinChatMessage").length, 2);
    assert.ok(r.json.posts.every((p) => p.state === "changed"), "кнопки «Навігація» вели на видалений пост");
    r = await call("/posts/buy/publish", "POST", {});
    assert.equal(r.json.posts.find((p) => p.id === "buy").state, "published");
    assert.equal(tg.calls.at(-1)[1].reply_markup.inline_keyboard.at(-1).at(-1).url, r.json.navUrl);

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
    assert.equal((await s.call("/")).json.channel.title, "Event Space ігри");
  } finally { s.close(); }
});

test("channel: content of the first version gets pictures, buttons and sub-sections; manual edits stay", async () => {
  const old = POSTS.filter((p) => p.section !== "dj").map((p, i) => ({ ...p, image: p.image.startsWith("site:") ? "" : p.image, buttons: [], photo: null, position: i, messageId: 20 + i, publishedSig: "x", publishedImage: "" }));
  old.find((p) => p.id === "buy").text = "Мій текст";
  old.find((p) => p.id === "guide-faq").image = "upload:abc";
  const nav = [...old].reverse().map((p) => ({ id: `nav-${p.id}`, label: p.id === "buy" ? "Купити зараз" : p.title, postId: p.id, url: "", half: false })).filter((b) => b.postId !== "guide-screen");
  const s = await start({ posts: old, channel: { chatId: "-1001", title: "Мій", username: "", navText: OLD_NAV_TEXT, nav, navMessageId: 9, navSig: "x", seedVersion: 1 } });
  try {
    const [a, b] = await Promise.all([s.call("/"), s.call("/")]);
    assert.deepEqual(a.json.nav, b.json.nav);
    const { posts, nav: next, navText } = a.json, get = (id) => posts.find((p) => p.id === id);
    assert.equal(posts.length, 16); assert.equal(navText, NAV_TEXT);
    assert.equal(get("helper-offer").image, "site:offer"); assert.equal(get("guide-faq").image, "upload:abc"); assert.equal(get("buy").text, "Мій текст");
    assert.ok(posts.every((p) => p.buttons.length > 0)); assert.equal(get("buy").state, "changed"); assert.equal(get("dj-remote").state, "draft");
    assert.deepEqual(next.filter((x) => x.header).map((x) => x.label.replace(/^\S+ /, "")), ["ІГРИ", "ПОМІЧНИКИ ВЕДУЧОГО", "ДЛЯ ДІДЖЕЯ", "ЗАПУСК І ГАЙДИ", "ДОСТУП"]);
    assert.ok(next.some((x) => x.label === "Купити зараз")); assert.ok(!next.some((x) => x.postId === "guide-screen"), "прибрану кнопку не повертаємо");
    assert.equal(next[next.findIndex((x) => x.id === "head-dj") + 1].postId, "dj-songs");
    assert.equal((await s.call("/")).json.nav.length, next.length, "другий раз нічого не додається");
  } finally { s.close(); }
});

test("channel: the new platform name reaches saved posts, and published pictures wait for an update", async () => {
  const row = (o) => ({ text: "Вхід у FunHost: https://funhost.app", section: "guides", photo: null, publishedSig: "x", ...o });
  const posts = [
    row({ id: "a", title: "Про FunHost", image: "site:start", publishedImage: "site:start", messageId: 11, buttons: [{ label: "🌐 Відкрити FunHost", url: "https://funhost.app" }] }),
    row({ id: "b", title: "Своє фото", image: "upload:1", publishedImage: "upload:1", messageId: 12, buttons: [] }),
  ];
  const nav = [{ id: "nav-a", label: "Про FunHost", half: false, postId: "a", url: "", header: false }];
  const s = await start({ posts, channel: { chatId: "-1001", title: "Мій", username: "", navText: "**НАВІГАЦІЯ FUNHOST**", nav, navMessageId: 9, navSig: "x", seedVersion: 2 } });
  try {
    s.tg.messages.set(11, {}); s.tg.messages.set(12, {});
    const { posts: [a, b], navText, nav: [button] } = (await s.call("/")).json;
    assert.equal(a.text, "Вхід у Event Space: https://funhost.app"); assert.equal(a.title, "Про Event Space");
    assert.deepEqual(a.buttons, [{ label: "🌐 Відкрити Event Space", url: "https://funhost.app" }]);
    assert.equal(navText, "**НАВІГАЦІЯ EVENT SPACE**"); assert.equal(button.label, "Про Event Space");
    assert.equal(a.state, "changed"); assert.equal(b.state, "changed");
    for (const id of ["a", "b"]) assert.equal((await s.call(`/posts/${id}/publish`, "POST", { bulk: true })).status, 200);
    assert.deepEqual(s.tg.calls.map((c) => c[0]).filter((m) => m.startsWith("edit")), ["editMessageMedia", "editMessageCaption"], "готову картинку замінено на місці, своє фото лишилося");
  } finally { s.close(); }
});

test("demo link opens the game at once, once a day per game", async () => {
  delete process.env.DATABASE_URL;
  const s = await start();
  const open = (game, ck) => fetch(`${s.base}/demo/${game}`, { redirect: "manual", headers: ck ? { cookie: ck } : {} });
  try {
    const r = await open("loud-races");
    assert.equal(r.status, 302); assert.equal(r.headers.get("location"), "/games/loud-races/host.html?demo=pryklad");
    assert.match(r.headers.get("set-cookie"), /funhost_guest_demo=/);
    const used = `funhost_guest_demo=${jwt.sign({ typ: "guest-demo", games: { "loud-races": Date.now() - 10 * 60 * 1000 } }, SECRET)}`;
    const again = await open("loud-races", used);
    assert.equal(again.status, 429); assert.match(await again.text(), /завтра/);
    assert.equal((await open("ceremony", used)).status, 302, "інша гра доступна");
    assert.equal((await open("nope")).status, 404);
  } finally { s.close(); }
});

test("channel: the navigation button sits beside a short button and below a long one", () => {
  const ch = { chatId: "-1001", username: "", navMessageId: 5 }, rows = (...labels) => postKeyboard(ch, { buttons: labels.map((label) => ({ label, url: "https://a.b" })) }).map((r) => r.map((b) => b.text));
  assert.deepEqual(rows("🎲 Спробувати гру"), [["🎲 Спробувати гру", "📌 Навігація"]]);
  assert.deepEqual(rows("▶️ Спробувати «Ялинку гостей»"), [["▶️ Спробувати «Ялинку гостей»"], ["📌 Навігація"]]);
  assert.deepEqual(rows(), [["📌 Навігація"]]);
  assert.deepEqual(postKeyboard({ ...ch, navMessageId: null }, { buttons: [] }), []);
});

test("second channel: its own posts, separate from the first one", async () => {
  const s = await start();
  const { tg, call } = s, FIRST = "-1001234567890", SECOND = "-1002222222222";
  const add = (id) => call("/api/telegram/webhook", "POST", { my_chat_member: { chat: { id: Number(id), type: "channel" }, from: { id: 777 }, new_chat_member: { status: "administrator" } } }, "", { "x-telegram-bot-api-secret-token": "hook" }).then(() => new Promise((r) => setTimeout(r, 200)));
  try {
    assert.equal((await call("/races", "GET", null, cookie("guest"))).status, 403);
    let r = await call("/races");
    assert.deepEqual(r.json.posts.map((p) => p.id), ["races-game", "races-start", "races-faq", "races-buy"]);
    assert.deepEqual(r.json.nav.map((b) => b.label), ["🎮 ІГРИ", "🏎 Гучні перегони", "⚙️ ЗАПУСК І ГАЙДИ", "🚀 Як запустити гру", "❓ Часті питання", "💳 ДОСТУП", "💳 Як купити", "🌐 Відкрити сайт"]);
    assert.doesNotMatch(JSON.stringify(r.json), /2\.0|помічник|діджей|вікторин|ялинк|стін[аиу] вітань|церемон/i, "про інше в каналі не згадуємо");
    assert.match(r.json.posts.at(-1).text, /День, 550 ₴/);
    for (const p of r.json.posts.slice(1)) assert.doesNotMatch(p.text, /перегон/i, "загальні пости не лише про одну гру");

    // Перший канал, далі другий: бот сам займає вільне місце, а зміна прав у першому нічого не плутає.
    await add(FIRST); await add(FIRST);
    assert.equal((await call("/")).json.channel.title, "Event Space ігри"); assert.equal((await call("/races")).json.channel, null);
    r = await call("/races/connect", "POST", { ref: FIRST });
    assert.equal(r.status, 409); assert.match(r.json.error, /уже підключено/);
    await add(SECOND);
    assert.equal((await call("/races")).json.channel.title, "Гучні перегони");

    await call("/races/nav/publish", "POST", {});
    for (const p of (await call("/races")).json.posts) assert.equal((await call(`/races/posts/${p.id}/publish`, "POST", { bulk: true })).status, 200);
    r = await call("/races/nav/publish", "POST", {});
    assert.ok(r.json.posts.every((p) => p.state === "published" && p.url.startsWith("https://t.me/c/2222222222/")));
    const sent = tg.calls.filter((c) => /^(send|edit|pin)/.test(c[0]) && String(c[1].chat_id).startsWith("-"));
    assert.ok(sent.length >= 7 && sent.every((c) => String(c[1].chat_id) === SECOND), "у перший канал нічого не пішло");
    assert.ok((await call("/")).json.posts.every((p) => p.state === "draft"));

    // Пост одного каналу не видно й не змінити через інший.
    for (const [path, method] of [["/posts/races-buy/publish", "POST"], ["/posts/races-buy", "DELETE"], ["/races/posts/buy/publish", "POST"], ["/races/posts/buy", "DELETE"], ["/races/posts/buy/photo", "GET"]]) assert.equal((await call(path, method, method === "POST" ? {} : null)).status, 404, path);
    r = await call("/races/posts", "POST", { section: "other", title: "Новина", text: "Текст", image: "" });
    assert.equal(r.json.posts.length, 5); assert.equal((await call("/")).json.posts.length, 16);
  } finally { s.close(); }
});

test("linking Telegram invites to the second channel, and only when that works", async () => {
  const s = await start();
  const { tg, call } = s;
  const link = async () => {
    const { json } = await call("/api/telegram/code", "POST", {}, cookie("guest"));
    const seen = tg.calls.length;
    await call("/api/telegram/webhook", "POST", { message: { text: `/start ${json.code}`, chat: { id: 888 } } }, "", { "x-telegram-bot-api-secret-token": "hook" });
    for (let i = 0; i < 100; i++) { const m = tg.calls.slice(seen).find((c) => c[0] === "sendMessage"); if (m) return m[1]; await new Promise((r) => setTimeout(r, 20)); }
    throw new Error("немає повідомлення");
  };
  const plain = async (why) => { const m = await link(); assert.match(m.text, /привʼязано/); assert.equal(m.reply_markup, undefined, why); assert.doesNotMatch(m.text, /канал/); };
  try {
    await plain("канал не підключено");
    let r = await call("/races/connect", "POST", { ref: "-1002222222222" });
    assert.equal(r.status, 200); assert.equal(r.json.invite, "missing", "без права запрошувати канал однаково підключається");
    await plain("у каналі ще порожньо");
    await call("/races/nav/publish", "POST", {});
    await plain("бот не має права запрошувати");
    r = await call("/races/invite", "POST", {});
    assert.equal(r.status, 409); assert.match(r.json.error, /Додавати підписників/);

    tg.state.invites = true;
    r = await call("/races/invite", "POST", {});
    assert.equal(r.json.invite, "ready");
    for (let i = 0; i < 2; i++) assert.deepEqual((await link()).reply_markup.inline_keyboard, [[{ text: "📣 Підписатися", url: "https://t.me/+Secret" }]]);
    assert.equal(tg.calls.filter((c) => c[0] === "createChatInviteLink").length, 4, "готове посилання не створюється знову");
    tg.state.member = "member";
    await plain("уже підписаний");
    assert.equal((await call("/")).json.invite, null, "перший канал нікого не запрошує");
  } finally { s.close(); }
});

for (const price of ["1 180", "1 550"]) test(`second channel: first texts become general, manual edits stay (week ${price})`, async () => {
  const row = (o) => ({ channelId: "races", section: "guides", title: "x", buttons: [], photo: null, publishedSig: "x", ...o });
  const posts = [
    row({ id: "races-buy", text: OLD_BUY.replace("1 550", price), image: "site:buy-races", publishedImage: "site:buy-races", messageId: 11 }),
    row({ id: "races-faq", text: "Мої питання", image: "site:faq", publishedImage: "site:faq", messageId: 12 }),
  ];
  const nav = [{ id: "head-games", label: "🎮 ГРА", postId: null, url: "", half: false, header: true }];
  const s = await start({ posts, races: { chatId: "-1002222222222", title: "Event Space", username: "", inviteUrl: "", navText: "📌 **НАВІГАЦІЯ EVENTSPACE 2.0**", nav, navMessageId: 10, navSig: "x", seedVersion: 3 } });
  try {
    s.tg.messages.set(11, {});
    const { json } = await s.call("/races"), get = (id) => json.posts.find((p) => p.id === id);
    assert.equal(json.navText, "📌 **НАВІГАЦІЯ EVENT SPACE**"); assert.equal(json.nav[0].label, "🎮 ІГРИ"); assert.equal(json.navState, "changed");
    assert.match(get("races-buy").text, /всі ігри Event Space/); assert.match(get("races-buy").text, /Тиждень, 1 550 ₴/); assert.equal(get("races-buy").image, "site:buy"); assert.equal(get("races-buy").state, "changed");
    assert.equal(get("races-faq").text, "Мої питання");
    assert.equal((await s.call("/races/posts/races-buy/publish", "POST", {})).status, 200);
    assert.equal(s.tg.calls.at(-1)[0], "editMessageMedia", "пост змінюється на місці");
  } finally { s.close(); }
});
