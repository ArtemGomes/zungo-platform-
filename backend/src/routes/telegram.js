// Привʼязка Telegram-акаунту до акаунту Event Space + вебхук для бота-пульта.
const express = require("express");
const crypto = require("crypto");
const { createRequireAuth } = require("../middleware/requireAuth");
const { isAdmin, listSubscriptions } = require("../lib/access");
const { accessLine } = require("../lib/accessReminders");
const { NAV_CALLBACK } = require("../lib/channel");
const { createPultManager } = require("../lib/telegramPult");
const { verifyInitData, signPult } = require("../lib/telegramApp");
const { GAME_NAMES } = require("../lib/gameNames");

const CODE_TTL_MS = 10 * 60 * 1000;
const code = () => crypto.randomBytes(4).toString("hex"); // 8 символів, зручно набрати/вставити

function createTelegramRouter({ prisma, jwtSecret, bot, botToken, gameHub, frontendUrl, webhookSecret, admins = [], channels = [] }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const codes = new Map(); // code -> { userId, expires }
  let botUsername = null;
  if (bot.enabled) bot.call("getMe", {}).then((r) => { if (r) botUsername = r.username; }).catch(() => {});

  function findUserIdByChat(chatId) {
    return prisma.user.findUnique({ where: { telegramChatId: String(chatId) } }).then((u) => (u ? u.id : null));
  }
  const pult = createPultManager({ bot, gameHub, frontendUrl, findUserIdByChat });

  const cleanup = setInterval(() => { const now = Date.now(); for (const [c, v] of codes) if (v.expires < now) codes.delete(c); }, 60 * 1000);
  if (cleanup.unref) cleanup.unref();

  // Адміністратор Event Space додав бота в канал: підключаємо його в адмінці самі, на перше вільне місце.
  // Уже підключені канали не чіпаємо. Саме підключення нічого в канал не публікує.
  async function onBotAdded(m) {
    if (!channels.length || m.chat?.type !== "channel" || m.new_chat_member?.status !== "administrator" || !m.from) return;
    const user = await prisma.user.findUnique({ where: { telegramChatId: String(m.from.id) } });
    if (!isAdmin(user, admins)) return;
    const chatId = String(m.chat.id), taken = await Promise.all(channels.map((c) => c.chatId()));
    const free = channels.find((c, i) => !taken[i]);
    if (!free || taken.includes(chatId)) return;
    await free.connect(chatId);
    await bot.sendMessage(String(m.from.id), "✅ Канал підключено. Пости й кнопки навігації: на сайті, «Адмін → Телеграм-канали».");
  }

  // Запрошення в канал — додаток до прив'язки: якщо щось не так, повідомлення йде без кнопки.
  async function channelInvite(telegramId) {
    try {
      for (const c of channels) { const invite = await c.inviteFor(telegramId); if (invite) return invite; }
    } catch (e) { console.error("telegram invite", e.message); }
    return null;
  }

  router.get("/status", requireAuth, (req, res) => {
    res.json({ linked: Boolean(req.user.telegramChatId), botUsername });
  });

  router.post("/code", requireAuth, (req, res) => {
    const c = code();
    codes.set(c, { userId: req.user.id, expires: Date.now() + CODE_TTL_MS });
    res.json({ code: c, expiresInSec: CODE_TTL_MS / 1000, botUsername });
  });

  router.post("/unlink", requireAuth, async (req, res) => {
    await prisma.user.update({ where: { id: req.user.id }, data: { telegramChatId: null } });
    gameHub.dropRemotes(req.user.id);
    res.json({ message: "Telegram відвʼязано" });
  });

  // Пульт (Mini App): за підписаними даними Telegram повертає ключ пульта і відкриті ігри цього акаунта.
  router.post("/app/session", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const tg = verifyInitData(req.body?.initData, botToken);
    if (!tg) return res.status(401).json({ code: "auth", error: "Закрийте пульт і відкрийте його ще раз кнопкою в боті." });
    const user = await prisma.user.findUnique({ where: { telegramChatId: tg.id } });
    if (!user) return res.status(403).json({ code: "unlinked", error: "Цей Telegram ще не привʼязано до акаунта Event Space." });
    if (user.status !== "ACTIVE") return res.status(403).json({ code: "blocked", error: "Акаунт Event Space зараз недоступний. Напишіть у підтримку." });
    const rooms = gameHub.roomsOf(user.id).map((r) => ({ game: r.game, name: GAME_NAMES[r.game] || r.game, room: r.room, laptop: r.laptop }));
    res.json({ token: signPult(user, jwtSecret), rooms, access: accessLine(await listSubscriptions(prisma, user.id), isAdmin(user, admins)) });
  });

  // Тіло вже розпарсив спільний express.json() у app.js до того, як запит дійшов сюди.
  router.post("/webhook", async (req, res) => {
    if (webhookSecret && req.headers["x-telegram-bot-api-secret-token"] !== webhookSecret) return res.sendStatus(401);
    res.sendStatus(200); // Telegram чекає швидку відповідь; решту робимо асинхронно нижче.
    const update = req.body || {};
    try {
      if (update.callback_query?.data === NAV_CALLBACK) { await bot.answerCallbackQuery(update.callback_query.id, { text: "Оберіть кнопку нижче 👇", cache_time: 86400 }); return; }
      if (update.callback_query) { await pult.handleCallback(update.callback_query); return; }
      if (update.my_chat_member) { await onBotAdded(update.my_chat_member); return; }
      const msg = update.message;
      if (!msg || typeof msg.text !== "string") return;
      const chatId = String(msg.chat.id);
      if (msg.text.startsWith("/start")) {
        const given = msg.text.slice(6).trim();
        const entry = given && codes.get(given);
        if (entry && entry.expires > Date.now()) {
          codes.delete(given);
          // Один Telegram-чат — один акаунт Event Space: знімаємо попередню прив'язку, якщо була.
          const before = await findUserIdByChat(chatId);
          await prisma.user.updateMany({ where: { telegramChatId: chatId }, data: { telegramChatId: null } });
          if (before) gameHub.dropRemotes(before);
          await prisma.user.update({ where: { id: entry.userId }, data: { telegramChatId: chatId } });
          const invite = await channelInvite(chatId);
          await bot.sendMessage(chatId, "✅ Акаунт Event Space привʼязано. Коли запустиш гру на ноутбуці, сюди прийде повідомлення з кнопкою «Відкрити пульт»."
            + (invite ? "\n\n📣 А ще підпишись на наш канал: там гайди й відповіді на часті питання." : ""),
          invite ? { reply_markup: { inline_keyboard: [[{ text: "📣 Підписатися", url: invite.url }]] } } : undefined);
        } else {
          await bot.sendMessage(chatId, "Привіт! Щоб привʼязати акаунт Event Space, зайди на сайті в «Акаунт → Telegram», отримай код і надішли його сюди командою: /start КОД");
        }
        return;
      }
    } catch (e) { console.error("telegram webhook", e.message); }
  });

  return { router, notifyRoomCreated: pult.notifyRoomCreated, notifyRoomFinished: pult.notifyRoomFinished };
}

module.exports = { createTelegramRouter };
