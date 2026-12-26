// Telegram-канали Event Space: пости й закріплена навігація з кнопками.
// Каналів два, у кожного свої пости: main (уся платформа) і races (EventSpace 2.0 в адмінці).
// Бот має бути адміністратором каналу з правами публікувати й редагувати повідомлення.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { z } = require("zod");
const { SEED_VERSION, SEEDS, RACES_OLD_TEXTS, POSTS, NAV_TEXT, OLD_NAV_TEXT, renameBrand, withTry, postButton, withHeaders } = require("./channelSeed");

const SECTIONS = ["games", "helpers", "dj", "guides", "buy", "other"];
const CAPTION_MAX = 1024; // підпис до фото (обмеження Telegram, рахується вже без розмітки)
const TEXT_MAX = 4096;
const PHOTO_MAX = 2 * 1024 * 1024;
const PUBLIC_DIRS = ["dist", "public"].map((d) => path.join(__dirname, "..", "..", "..", "frontend", d));
const NAV_CALLBACK = "nav"; // натиснули назву підрозділу в навігації

class ChannelError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const sha = (v) => crypto.createHash("sha256").update(v).digest("hex").slice(0, 16);
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Проста розмітка адмінки → HTML для Telegram. Усе інше екранується, тож зламати розмітку не можна.
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
const BOLD = /\*\*([^*\n]+)\*\*/g;
const toHtml = (text) => esc(text).replace(LINK, '<a href="$2">$1</a>').replace(BOLD, "<b>$1</b>");
const plainLength = (text) => text.replace(LINK, "$1").replace(BOLD, "$1").length;

const isUrl = (s) => /^https?:\/\/[^\s]+\.[^\s]+$/.test(s);
const postSchema = z.object({
  section: z.enum(SECTIONS),
  title: z.string().trim().min(1, "Вкажіть назву").max(64, "Назва кнопки: до 64 символів"),
  text: z.string().trim().min(1, "Напишіть текст поста").max(6000),
  image: z.string().regex(/^(|game:[a-z0-9-]{1,40}|site:[a-z0-9-]{1,40}|upload)$/),
  buttons: z.array(z.object({
    label: z.string().trim().min(1, "У кожної кнопки має бути назва").max(64),
    url: z.string().trim().max(500).refine(isUrl, "Посилання кнопки має починатися з https://"),
  })).max(6, "Під постом може бути до 6 кнопок").default([]),
  photo: z.string().max(3_000_000).nullish(), // data:image/jpeg;base64,… — лише коли завантажено нове фото
});
const navSchema = z.object({
  navText: z.string().trim().min(1, "Напишіть текст над кнопками").max(6000),
  nav: z.array(z.object({
    id: z.string().min(1).max(60),
    label: z.string().trim().min(1, "У кожної кнопки має бути назва").max(64),
    postId: z.string().max(60).nullable(),
    url: z.string().trim().max(500),
    half: z.boolean(),
    header: z.boolean().default(false),
  }).refine((b) => b.header || b.postId || isUrl(b.url), "Кнопці потрібен пост або посилання, що починається з https://")).max(60, "Забагато кнопок"),
});

function parsePhoto(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || "");
  const buf = m && Buffer.from(m[1], "base64");
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new ChannelError("Фото має бути у форматі JPEG");
  if (buf.length > PHOTO_MAX) throw new ChannelError("Фото завелике");
  return buf;
}

function checkLength(text, image) {
  const max = image ? CAPTION_MAX : TEXT_MAX, n = plainLength(text);
  if (n > max) throw new ChannelError(`Текст задовгий: ${n} із ${max} символів${image ? " (обмеження Telegram для поста з фото)" : ""}`);
}

// Кнопки під постом. Остання завжди «Навігація»: веде на закріплений пост, для тих, хто його не помітив.
// Поруч із короткою кнопкою стає в той самий ряд; довгу назву в пів ряду Telegram обрізав би.
const NAV_LABEL = "📌 Навігація";
const SHORT_LABEL = 20;
function postKeyboard(channel, post) {
  const rows = post.buttons.map((b) => [{ text: b.label, url: b.url }]);
  const url = postUrl(channel, channel.navMessageId);
  if (!url) return rows;
  const last = rows.at(-1), nav = { text: NAV_LABEL, url };
  if (last && [...last[0].text].length <= SHORT_LABEL) last.push(nav); else rows.push([nav]);
  return rows;
}

// Адреса навігації входить у підпис: якщо її опублікували заново, пости теж чекають оновлення.
const postSig = (channel, p) => sha(JSON.stringify([p.text, p.image, postKeyboard(channel, p)]));
const postState = (channel, p) => (!p.messageId ? "draft" : p.publishedSig === postSig(channel, p) ? "published" : "changed");

// Адреса поста: у закритому каналі t.me/c/<id без -100>/<повідомлення>, у публічному t.me/<імʼя>/<повідомлення>.
function postUrl(channel, messageId) {
  if (!channel.chatId || !messageId) return null;
  return channel.username ? `https://t.me/${channel.username}/${messageId}` : `https://t.me/c/${channel.chatId.replace(/^-100/, "")}/${messageId}`;
}

// Дві сусідні «половинки» стають в один ряд; решта кнопок на всю ширину. Кнопки на неопубліковані пости пропускаємо.
function navKeyboard(channel, posts) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const rows = []; let open = false, header = null;
  for (const b of channel.nav) {
    // Назва підрозділу: кольорова кнопка без посилання. Порожній підрозділ не показуємо.
    if (b.header) { header = { text: b.label, callback_data: NAV_CALLBACK, style: "primary" }; continue; }
    const url = b.postId ? postUrl(channel, byId.get(b.postId)?.messageId) : b.url;
    if (!url) continue;
    const button = { text: b.label, url };
    if (header) { rows.push([header]); header = null; open = false; }
    if (b.half && open) { rows[rows.length - 1].push(button); open = false; }
    else { rows.push([button]); open = b.half; }
  }
  return rows;
}

// Приймає посилання на пост (t.me/c/123/4), id каналу або @імʼя публічного каналу.
function parseChannelRef(input) {
  const s = String(input || "").trim();
  let m = /t\.me\/c\/(\d{5,15})(?:\/|$|\?)/.exec(s); if (m) return `-100${m[1]}`;
  if (/^-100\d{5,15}$/.test(s)) return s;
  m = /^(?:https?:\/\/)?t\.me\/([A-Za-z]\w{3,31})(?:\/\d+)?\/?$/.exec(s) || /^@([A-Za-z]\w{3,31})$/.exec(s);
  return m ? `@${m[1]}` : null;
}

// "game:<id>" → обкладинка гри, "site:<назва>" → готова картинка для каналу.
function imageFile(image) {
  const [kind, name] = image.split(":");
  const file = kind === "game" ? path.join("games", name, "cover.jpg") : path.join("channel", `${name}.jpg`);
  return PUBLIC_DIRS.map((d) => path.join(d, file)).find((f) => fs.existsSync(f)) || null;
}

// Усі звернення до каналів йдуть по черзі: подвійний клік не створить другий пост,
// а той самий канал не підключиться двічі.
function createQueue() {
  let queue = Promise.resolve();
  return (fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };
}

function createChannels({ prisma, bot }) {
  const inTurn = createQueue();
  return Object.fromEntries(Object.keys(SEEDS).map((key) => [key, createChannel({ prisma, bot, key, inTurn })]));
}

function createChannel({ prisma, bot, key: ID, inTurn }) {
  const seed = SEEDS[ID];

  async function load() {
    let channel = await prisma.telegramChannel.findUnique({ where: { id: ID } });
    if (!channel) {
      await prisma.channelPost.createMany({ data: seed.posts.map((p, i) => ({ ...p, channelId: ID, position: i })), skipDuplicates: true });
      channel = await prisma.telegramChannel.upsert({ where: { id: ID }, create: { id: ID, navText: seed.navText, nav: seed.nav, seedVersion: seed.version }, update: {} });
    }
    if (ID === "races") return channel.seedVersion < seed.version ? generalize(channel) : channel;
    if (channel.seedVersion < 2) channel = await upgrade(channel);
    return channel.seedVersion < SEED_VERSION ? rename(channel) : channel;
  }

  // Перші тексти другого каналу називали його «2.0» і були лише про одну гру. Тексти, правлені вручну, не чіпаємо.
  async function generalize(channel) {
    for (const p of await listPosts()) {
      const fresh = seed.posts.find((s) => s.id === p.id);
      const text = fresh && RACES_OLD_TEXTS[p.id]?.includes(sha(p.text)) ? fresh.text : p.text;
      const image = p.image === "site:buy-races" ? "site:buy" : p.image;
      if (text !== p.text || image !== p.image) await prisma.channelPost.update({ where: { id: p.id }, data: { text, image } });
    }
    const nav = channel.nav.map((b) => (b.id === "head-games" && b.label === "🎮 ГРА" ? { ...b, label: "🎮 ІГРИ" } : b));
    await prisma.telegramChannel.updateMany({ where: { id: ID, seedVersion: channel.seedVersion }, data: { nav, navText: channel.navText.replace("EVENTSPACE 2.0", "EVENT SPACE"), seedVersion: seed.version } });
    return prisma.telegramChannel.findUnique({ where: { id: ID } });
  }

  // Канал, заповнений першою версією: додаємо картинки, кнопки, пости для діджея й підрозділи.
  // Те, що вже змінили вручну (фото, тексти, назви кнопок), не чіпаємо. Крок безпечно повторити.
  async function upgrade(channel) {
    const old = new Map((await listPosts()).map((p) => [p.id, p]));
    const added = POSTS.filter((p) => p.section === "dj" && !old.has(p.id));
    await prisma.channelPost.createMany({ data: added.map((p) => ({ ...p, position: 100 + POSTS.indexOf(p) })), skipDuplicates: true });
    for (const p of POSTS) {
      const o = old.get(p.id);
      const text = o && p.section === "games" ? withTry(o.text) : o?.text;
      if (o) await prisma.channelPost.update({ where: { id: p.id }, data: { ...(plainLength(text) <= CAPTION_MAX ? { text } : {}), ...(o.image ? {} : { image: p.image }), ...(o.buttons?.length ? {} : { buttons: p.buttons }) } });
    }
    const section = new Map([...old.values(), ...added].map((p) => [p.id, p.section]));
    const nav = withHeaders([...channel.nav, ...added.map(postButton)], (id) => section.get(id));
    await prisma.telegramChannel.updateMany({ where: { id: ID, seedVersion: channel.seedVersion }, data: { nav, seedVersion: 2, ...(channel.navText === OLD_NAV_TEXT ? { navText: NAV_TEXT } : {}) } });
    return prisma.telegramChannel.findUnique({ where: { id: ID } });
  }

  // Нова назва платформи: замінюємо її в збережених постах, кнопках і навігації. Решту тексту не чіпаємо.
  // На готових картинках назва теж інша, тож опубліковані пости з ними чекають повторної публікації.
  async function rename(channel) {
    const label = (b) => ({ ...b, label: renameBrand(b.label).slice(0, 64) });
    for (const p of await listPosts()) {
      const text = renameBrand(p.text);
      await prisma.channelPost.update({ where: { id: p.id }, data: {
        title: renameBrand(p.title).slice(0, 64), buttons: (p.buttons || []).map(label),
        ...(plainLength(text) <= (p.image ? CAPTION_MAX : TEXT_MAX) ? { text } : {}),
        ...(p.messageId && /^(game|site):/.test(p.publishedImage) ? { publishedImage: "old", publishedSig: "" } : {}),
      } });
    }
    await prisma.telegramChannel.updateMany({ where: { id: ID, seedVersion: channel.seedVersion }, data: { nav: channel.nav.map(label), navText: renameBrand(channel.navText), seedVersion: SEED_VERSION } });
    return prisma.telegramChannel.findUnique({ where: { id: ID } });
  }
  const listPosts = () => prisma.channelPost.findMany({ where: { channelId: ID }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], omit: { photo: true } });
  // Пост іншого каналу звідси не видно й не змінити.
  async function findPost(id, options = {}) {
    const post = await prisma.channelPost.findUnique({ where: { id }, ...options });
    if (!post || post.channelId !== ID) throw new ChannelError("Пост не знайдено", 404);
    return post;
  }
  // Запрошення для людей, які щойно прив'язали Telegram. Кличемо лише в канал із SEEDS.invites, коли в ньому вже є навігація.
  const inviteUrl = (channel) => (channel.username ? `https://t.me/${channel.username}` : channel.inviteUrl);
  async function createInvite() {
    const channel = await connected();
    if (!seed.invites || inviteUrl(channel)) return;
    const r = await bot.request("createChatInviteLink", { chat_id: channel.chatId, name: "Event Space: бот" });
    if (!r.ok) throw /not enough rights|CHAT_ADMIN_REQUIRED|administrator/i.test(r.description || "") ? new ChannelError("Боту бракує права «Додавати підписників». Увімкніть його в Telegram: канал → Адміністратори → наш бот.", 409) : fail(r);
    await prisma.telegramChannel.update({ where: { id: ID }, data: { inviteUrl: r.result.invite_link } });
  }
  async function inviteFor(userId) {
    if (!seed.invites) return null;
    let channel = await load();
    if (!channel.chatId || !channel.navMessageId) return null;
    const member = await bot.request("getChatMember", { chat_id: channel.chatId, user_id: Number(userId) });
    if (member.ok && member.result.status !== "left") return null; // уже підписаний (або його вилучили)
    if (!inviteUrl(channel)) { await createInvite(); channel = await load(); }
    return { title: channel.title, url: inviteUrl(channel) };
  }
  const navSig = (channel, posts) => sha(JSON.stringify([channel.navText, navKeyboard(channel, posts)]));

  async function snapshot() {
    const channel = await load(), posts = await listPosts();
    return {
      botEnabled: bot.enabled,
      channel: channel.chatId ? { title: channel.title, username: channel.username } : null,
      invite: !seed.invites || !channel.chatId ? null : inviteUrl(channel) ? "ready" : "missing",
      navText: channel.navText, nav: channel.nav,
      navState: !channel.navMessageId ? "draft" : channel.navSig === navSig(channel, posts) ? "published" : "changed",
      navUrl: postUrl(channel, channel.navMessageId),
      posts: posts.map((p) => ({ id: p.id, section: p.section, title: p.title, text: p.text, image: p.image, buttons: p.buttons, state: postState(channel, p), url: postUrl(channel, p.messageId) })),
    };
  }

  async function tg(method, payload, file) {
    let r = await bot.request(method, payload, file);
    if (!r.ok && r.retryAfter && r.retryAfter <= 40) { await new Promise((ok) => setTimeout(ok, r.retryAfter * 1000)); r = await bot.request(method, payload, file); }
    return r;
  }
  function fail(r) {
    const d = r.description || "немає зв’язку";
    if (/not enough rights|administrator|CHAT_ADMIN_REQUIRED|need administrator/i.test(d)) return new ChannelError("Боту бракує прав у каналі. Дозвольте йому публікувати й редагувати повідомлення.", 409);
    if (/chat not found|bot was kicked|bot is not a member/i.test(d)) return new ChannelError("Бот не бачить каналу. Перевірте, що він там адміністратор.", 409);
    return new ChannelError(`Telegram відповів: ${d}`, 502);
  }
  const gone = (r) => /message to edit not found|message_id_invalid/i.test(r.description || "");
  const same = (r) => /message is not modified/i.test(r.description || "");

  async function connect(ref) {
    if (!bot.enabled) throw new ChannelError("Бота не налаштовано на сервері", 409);
    const target = parseChannelRef(ref);
    if (!target) throw new ChannelError("Не схоже на посилання з каналу. Скопіюйте посилання на будь-який пост: воно починається з https://t.me/");
    const chat = await tg("getChat", { chat_id: target });
    if (!chat.ok) throw fail(chat);
    if (chat.result.type !== "channel") throw new ChannelError("Це не канал");
    const me = await tg("getMe", {});
    if (!me.ok) throw fail(me);
    const member = await tg("getChatMember", { chat_id: chat.result.id, user_id: me.result.id });
    if (!member.ok) throw fail(member);
    const m = member.result;
    if (m.status !== "administrator" || !m.can_post_messages || !m.can_edit_messages) throw new ChannelError("Зробіть бота адміністратором каналу й дозвольте публікувати та редагувати повідомлення.", 409);
    return inTurn(async () => {
      const old = await load(), chatId = String(chat.result.id);
      if (await prisma.telegramChannel.findFirst({ where: { chatId, id: { not: ID } } })) throw new ChannelError("Цей канал уже підключено на сусідній вкладці. Вставте посилання з іншого каналу.", 409);
      const data = { chatId, title: chat.result.title || "", username: chat.result.username || "" };
      if (old.chatId && old.chatId !== chatId) {
        // Інший канал: старі повідомлення лишаються в старому, тут усе публікуємо заново.
        Object.assign(data, { navMessageId: null, navSig: "", inviteUrl: "" });
        await prisma.channelPost.updateMany({ where: { channelId: ID }, data: { messageId: null, publishedSig: "", publishedImage: "" } });
      }
      await prisma.telegramChannel.update({ where: { id: ID }, data });
      // Без права запрошувати канал усе одно працює; в адмінці буде підказка.
      try { await createInvite(); } catch (e) { console.error("telegram invite", e.message); }
    });
  }

  async function connected() {
    const channel = await load();
    if (!channel.chatId) throw new ChannelError("Спершу підключіть канал", 409);
    return channel;
  }

  async function photoOf(post) {
    if (!post.image) return null;
    if (!post.image.startsWith("upload:")) {
      const file = imageFile(post.image);
      if (!file) throw new ChannelError("Не знайдено цю картинку");
      return fs.promises.readFile(file);
    }
    if (!post.photo) throw new ChannelError("Фото не знайдено, завантажте його ще раз");
    return Buffer.from(post.photo);
  }

  async function sendNav() {
    const channel = await connected(), posts = await listPosts();
    const inline_keyboard = navKeyboard(channel, posts);
    const body = { chat_id: channel.chatId, text: toHtml(channel.navText), parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard } };
    let messageId = channel.navMessageId, sent = false;
    if (messageId) {
      const r = await tg("editMessageText", { ...body, message_id: messageId });
      if (!r.ok && gone(r)) messageId = null; // навігацію видалили в Telegram: публікуємо нову
      else if (!r.ok && !same(r)) throw fail(r);
    }
    if (!messageId) {
      const r = await tg("sendMessage", { ...body, disable_notification: true });
      if (!r.ok) throw fail(r);
      messageId = r.result.message_id; sent = true;
    }
    await prisma.telegramChannel.update({ where: { id: ID }, data: { navMessageId: messageId, navSig: navSig(channel, posts) } });
    if (sent) {
      const pin = await tg("pinChatMessage", { chat_id: channel.chatId, message_id: messageId, disable_notification: true });
      if (!pin.ok) return { warning: "Навігацію опубліковано, але закріпити її не вдалося. Закріпіть цей пост у Telegram вручну." };
    }
    return {};
  }
  const publishNav = () => inTurn(sendNav);

  // bulk: публікуємо багато постів поспіль, навігацію сторінка оновить один раз наприкінці.
  const publishPost = (id, { bulk = false } = {}) => inTurn(async () => {
    const channel = await connected();
    const post = await findPost(id);
    checkLength(post.text, post.image);
    const html = toHtml(post.text), chat_id = channel.chatId, sig = postSig(channel, post);
    const reply_markup = { inline_keyboard: postKeyboard(channel, post) };
    const text = { chat_id, text: html, parse_mode: "HTML", reply_markup, link_preview_options: { is_disabled: true } };
    let messageId = post.messageId;
    if (messageId && post.publishedSig === sig) return {};
    if (messageId) {
      let r;
      if (!post.image && post.publishedImage) throw new ChannelError("Telegram не дозволяє прибрати фото з опублікованого поста. Оберіть інше фото або видаліть пост і створіть новий.", 409);
      if (!post.image) r = await tg("editMessageText", { ...text, message_id: messageId });
      else if (post.image === post.publishedImage) r = await tg("editMessageCaption", { chat_id, message_id: messageId, caption: html, parse_mode: "HTML", reply_markup });
      else r = await tg("editMessageMedia", { chat_id, message_id: messageId, media: { type: "photo", media: "attach://photo", caption: html, parse_mode: "HTML" }, reply_markup }, await photoOf(post));
      if (!r.ok && gone(r)) messageId = null;
      else if (!r.ok && !same(r)) throw fail(r);
    }
    const isNew = !messageId;
    if (isNew) {
      const r = post.image ? await tg("sendPhoto", { chat_id, caption: html, parse_mode: "HTML", reply_markup }, await photoOf(post)) : await tg("sendMessage", text);
      if (!r.ok) throw fail(r);
      messageId = r.result.message_id;
    }
    await prisma.channelPost.update({ where: { id }, data: { messageId, publishedSig: sig, publishedImage: post.image } });
    // Навігація вже в каналі: кнопка на новий пост з'являється в ній сама.
    if (isNew && !bulk && channel.navMessageId) {
      try { return await sendNav(); } catch (e) { return { warning: `Пост опубліковано, але навігацію не оновлено. ${e.message}` }; }
    }
    return {};
  });

  function fields(input, old) {
    const { photo, ...data } = input;
    if (data.image === "upload") {
      if (photo) { data.photo = parsePhoto(photo); data.image = `upload:${sha(data.photo)}`; }
      else if (old && old.image.startsWith("upload:")) data.image = old.image;
      else throw new ChannelError("Завантажте фото");
    } else {
      if (data.image && !imageFile(data.image)) throw new ChannelError("Не знайдено цю картинку");
      data.photo = null;
    }
    checkLength(data.text, data.image);
    return data;
  }

  const savePost = (id, input) => inTurn(async () => {
    const channel = await load();
    if (id) {
      const old = await findPost(id);
      await prisma.channelPost.update({ where: { id }, data: fields(input, old) });
      return id;
    }
    const posts = await listPosts();
    const post = await prisma.channelPost.create({ data: { ...fields(input), channelId: ID, position: posts.reduce((m, p) => Math.max(m, p.position + 1), 0) } });
    // Кнопку на новий пост ставимо після останньої кнопки того ж розділу.
    const nav = [...channel.nav], section = new Map(posts.map((p) => [p.id, p.section]));
    let at = nav.findLastIndex((b) => b.postId && section.get(b.postId) === post.section);
    if (at < 0) at = nav.findLastIndex((b) => b.postId);
    nav.splice(at + 1, 0, { id: `nav-${post.id}`, label: post.title, postId: post.id, url: "", half: false, header: false });
    await prisma.telegramChannel.update({ where: { id: ID }, data: { nav } });
    return post.id;
  });

  const deletePost = (id) => inTurn(async () => {
    const channel = await load();
    const post = await findPost(id, { omit: { photo: true } });
    let warning;
    if (post.messageId && channel.chatId) {
      const r = await tg("deleteMessage", { chat_id: channel.chatId, message_id: post.messageId });
      if (!r.ok && !/message to delete not found/i.test(r.description || "")) warning = "Тут пост видалено, але в каналі він лишився. Видаліть його в Telegram вручну.";
    }
    await prisma.channelPost.delete({ where: { id } });
    await prisma.telegramChannel.update({ where: { id: ID }, data: { nav: channel.nav.filter((b) => b.postId !== id) } });
    if (channel.navMessageId) {
      try { await sendNav(); } catch (e) { warning = `${warning ? warning + " " : ""}Навігацію не оновлено. ${e.message}`; }
    }
    return { warning };
  });

  const saveNav = ({ navText, nav }) => inTurn(async () => {
    if (plainLength(navText) > TEXT_MAX) throw new ChannelError("Текст навігації задовгий");
    await load();
    const known = new Set((await listPosts()).map((p) => p.id));
    if (nav.some((b) => b.postId && !known.has(b.postId))) throw new ChannelError("Одна з кнопок веде на видалений пост. Оновіть сторінку.", 409);
    await prisma.telegramChannel.update({ where: { id: ID }, data: { navText, nav: nav.map((b) => ({ ...b, postId: b.header ? null : b.postId, url: b.header || b.postId ? "" : b.url })) } });
  });

  const getPhoto = async (id) => (await findPost(id)).photo || null;

  return { snapshot, connect, createInvite, inviteFor, chatId: async () => (await load()).chatId, publishNav, publishPost, savePost, deletePost, saveNav, getPhoto };
}

module.exports = { NAV_CALLBACK, createChannels, postKeyboard, ChannelError, postSchema, navSchema, toHtml, plainLength, navKeyboard, parseChannelRef };
