// Закритий Telegram-канал FunHost: пости й закріплена навігація з кнопками.
// Бот має бути адміністратором каналу з правами публікувати й редагувати повідомлення.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { z } = require("zod");
const { POSTS, NAV_TEXT, NAV } = require("./channelSeed");

const ID = "main";
const SECTIONS = ["games", "helpers", "guides", "buy", "other"];
const CAPTION_MAX = 1024; // підпис до фото (обмеження Telegram, рахується вже без розмітки)
const TEXT_MAX = 4096;
const PHOTO_MAX = 2 * 1024 * 1024;
const GAMES_DIRS = ["dist", "public"].map((d) => path.join(__dirname, "..", "..", "..", "frontend", d, "games"));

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

const postSchema = z.object({
  section: z.enum(SECTIONS),
  title: z.string().trim().min(1, "Вкажіть назву").max(64, "Назва кнопки: до 64 символів"),
  text: z.string().trim().min(1, "Напишіть текст поста").max(6000),
  image: z.string().regex(/^(|game:[a-z0-9-]{1,40}|upload)$/),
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
  }).refine((b) => b.postId || /^https?:\/\/[^\s]+\.[^\s]+$/.test(b.url), "Кнопці потрібен пост або посилання, що починається з https://")).max(60, "Забагато кнопок"),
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

const postSig = (p) => sha(JSON.stringify([p.text, p.image]));
const postState = (p) => (!p.messageId ? "draft" : p.publishedSig === postSig(p) ? "published" : "changed");

// Адреса поста: у закритому каналі t.me/c/<id без -100>/<повідомлення>, у публічному t.me/<імʼя>/<повідомлення>.
function postUrl(channel, messageId) {
  if (!channel.chatId || !messageId) return null;
  return channel.username ? `https://t.me/${channel.username}/${messageId}` : `https://t.me/c/${channel.chatId.replace(/^-100/, "")}/${messageId}`;
}

// Дві сусідні «половинки» стають в один ряд; решта кнопок на всю ширину. Кнопки на неопубліковані пости пропускаємо.
function navKeyboard(channel, posts) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const rows = []; let open = false;
  for (const b of channel.nav) {
    const url = b.postId ? postUrl(channel, byId.get(b.postId)?.messageId) : b.url;
    if (!url) continue;
    const button = { text: b.label, url };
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

function coverFile(gameId) {
  return GAMES_DIRS.map((d) => path.join(d, gameId, "cover.jpg")).find((f) => fs.existsSync(f)) || null;
}

function createChannel({ prisma, bot }) {
  // Усі звернення до каналу йдуть по черзі: подвійний клік не створить другий пост.
  let queue = Promise.resolve();
  const inTurn = (fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };

  async function load() {
    let channel = await prisma.telegramChannel.findUnique({ where: { id: ID } });
    if (!channel) {
      await prisma.channelPost.createMany({ data: POSTS.map((p, i) => ({ ...p, position: i })), skipDuplicates: true });
      channel = await prisma.telegramChannel.upsert({ where: { id: ID }, create: { id: ID, navText: NAV_TEXT, nav: NAV }, update: {} });
    }
    return channel;
  }
  const listPosts = () => prisma.channelPost.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], omit: { photo: true } });
  const navSig = (channel, posts) => sha(JSON.stringify([channel.navText, navKeyboard(channel, posts)]));

  async function snapshot() {
    const channel = await load(), posts = await listPosts();
    return {
      botEnabled: bot.enabled,
      channel: channel.chatId ? { title: channel.title, username: channel.username } : null,
      navText: channel.navText, nav: channel.nav,
      navState: !channel.navMessageId ? "draft" : channel.navSig === navSig(channel, posts) ? "published" : "changed",
      navUrl: postUrl(channel, channel.navMessageId),
      posts: posts.map((p) => ({ id: p.id, section: p.section, title: p.title, text: p.text, image: p.image, state: postState(p), url: postUrl(channel, p.messageId) })),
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
      const data = { chatId, title: chat.result.title || "", username: chat.result.username || "" };
      if (old.chatId && old.chatId !== chatId) {
        // Інший канал: старі повідомлення лишаються в старому, тут усе публікуємо заново.
        Object.assign(data, { navMessageId: null, navSig: "" });
        await prisma.channelPost.updateMany({ data: { messageId: null, publishedSig: "", publishedImage: "" } });
      }
      await prisma.telegramChannel.update({ where: { id: ID }, data });
    });
  }

  async function connected() {
    const channel = await load();
    if (!channel.chatId) throw new ChannelError("Спершу підключіть канал", 409);
    return channel;
  }

  async function photoOf(post) {
    if (!post.image) return null;
    if (post.image.startsWith("game:")) {
      const file = coverFile(post.image.slice(5));
      if (!file) throw new ChannelError("Не знайдено обкладинку цієї гри");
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

  const publishPost = (id) => inTurn(async () => {
    const channel = await connected();
    const post = await prisma.channelPost.findUnique({ where: { id } });
    if (!post) throw new ChannelError("Пост не знайдено", 404);
    checkLength(post.text, post.image);
    const html = toHtml(post.text), chat_id = channel.chatId, sig = postSig(post);
    const text = { chat_id, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true } };
    let messageId = post.messageId;
    if (messageId && post.publishedSig === sig) return {};
    if (messageId) {
      let r;
      if (!post.image && post.publishedImage) throw new ChannelError("Telegram не дозволяє прибрати фото з опублікованого поста. Оберіть інше фото або видаліть пост і створіть новий.", 409);
      if (!post.image) r = await tg("editMessageText", { ...text, message_id: messageId });
      else if (post.image === post.publishedImage) r = await tg("editMessageCaption", { chat_id, message_id: messageId, caption: html, parse_mode: "HTML" });
      else r = await tg("editMessageMedia", { chat_id, message_id: messageId, media: { type: "photo", media: "attach://photo", caption: html, parse_mode: "HTML" } }, await photoOf(post));
      if (!r.ok && gone(r)) messageId = null;
      else if (!r.ok && !same(r)) throw fail(r);
    }
    const isNew = !messageId;
    if (isNew) {
      const r = post.image ? await tg("sendPhoto", { chat_id, caption: html, parse_mode: "HTML" }, await photoOf(post)) : await tg("sendMessage", text);
      if (!r.ok) throw fail(r);
      messageId = r.result.message_id;
    }
    await prisma.channelPost.update({ where: { id }, data: { messageId, publishedSig: sig, publishedImage: post.image } });
    // Навігація вже в каналі: кнопка на новий пост з'являється в ній сама.
    if (isNew && channel.navMessageId) {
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
      if (data.image && !coverFile(data.image.slice(5))) throw new ChannelError("Не знайдено обкладинку цієї гри");
      data.photo = null;
    }
    checkLength(data.text, data.image);
    return data;
  }

  const savePost = (id, input) => inTurn(async () => {
    const channel = await load();
    if (id) {
      const old = await prisma.channelPost.findUnique({ where: { id } });
      if (!old) throw new ChannelError("Пост не знайдено", 404);
      await prisma.channelPost.update({ where: { id }, data: fields(input, old) });
      return id;
    }
    const posts = await listPosts();
    const post = await prisma.channelPost.create({ data: { ...fields(input), position: posts.reduce((m, p) => Math.max(m, p.position + 1), 0) } });
    // Кнопку на новий пост ставимо після останньої кнопки того ж розділу.
    const nav = [...channel.nav], section = new Map(posts.map((p) => [p.id, p.section]));
    let at = nav.findLastIndex((b) => b.postId && section.get(b.postId) === post.section);
    if (at < 0) at = nav.findLastIndex((b) => b.postId);
    nav.splice(at + 1, 0, { id: `nav-${post.id}`, label: post.title, postId: post.id, url: "", half: false });
    await prisma.telegramChannel.update({ where: { id: ID }, data: { nav } });
    return post.id;
  });

  const deletePost = (id) => inTurn(async () => {
    const channel = await load();
    const post = await prisma.channelPost.findUnique({ where: { id }, omit: { photo: true } });
    if (!post) throw new ChannelError("Пост не знайдено", 404);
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
    await prisma.telegramChannel.update({ where: { id: ID }, data: { navText, nav: nav.map((b) => ({ ...b, url: b.postId ? "" : b.url })) } });
  });

  const getPhoto = async (id) => (await prisma.channelPost.findUnique({ where: { id }, select: { photo: true } }))?.photo || null;

  return { snapshot, connect, isConnected: async () => Boolean((await load()).chatId), publishNav, publishPost, savePost, deletePost, saveNav, getPhoto };
}

module.exports = { createChannel, ChannelError, postSchema, navSchema, toHtml, plainLength, navKeyboard, parseChannelRef };
