// Привʼязка Telegram-акаунту до акаунту FunHost + вебхук для бота-пульта.
const express = require("express");
const crypto = require("crypto");
const { createRequireAuth } = require("../middleware/requireAuth");
const { isAdmin } = require("../lib/access");
const { NAV_CALLBACK } = require("../lib/channel");
const { createPultManager } = require("../lib/telegramPult");

const CODE_TTL_MS = 10 * 60 * 1000;
const code = () => crypto.randomBytes(4).toString("hex"); // 8 символів, зручно набрати/вставити

function createTelegramRouter({ prisma, jwtSecret, bot, gameHub, frontendUrl, webhookSecret, admins = [], channel }) {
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

  // Адміністратор FunHost додав бота в канал: підключаємо його в адмінці самі. Лише якщо жоден канал
  // ще не підключено, щоб випадкове додавання бота в інший канал нічого не змінило.
  async function onBotAdded(m) {
    if (!channel || m.chat?.type !== "channel" || m.new_chat_member?.status !== "administrator" || !m.from) return;
    const user = await prisma.user.findUnique({ where: { telegramChatId: String(m.from.id) } });
    if (!isAdmin(user, admins) || await channel.isConnected()) return;
    await channel.connect(String(m.chat.id));
    await bot.sendMessage(String(m.from.id), "✅ Канал підключено. Пости й кнопки навігації: на сайті, «Адмін → Телеграм-канал».");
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
    res.json({ message: "Telegram відвʼязано" });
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
          // Один Telegram-чат — один акаунт FunHost: знімаємо попередню прив'язку, якщо була.
          await prisma.user.updateMany({ where: { telegramChatId: chatId }, data: { telegramChatId: null } });
          await prisma.user.update({ where: { id: entry.userId }, data: { telegramChatId: chatId } });
          await bot.sendMessage(chatId, "✅ Акаунт FunHost привʼязано. Коли запустиш гру зі пультом модератора («Стіна вітань» або «Ялинка гостей»), сюди прийде повідомлення з кнопкою «Відкрити пульт».");
        } else {
          await bot.sendMessage(chatId, "Привіт! Щоб привʼязати акаунт FunHost, зайди на сайті в «Акаунт → Telegram», отримай код і надішли його сюди командою: /start КОД");
        }
        return;
      }
    } catch (e) { console.error("telegram webhook", e.message); }
  });

  return { router, notifyRoomCreated: pult.notifyRoomCreated, notifyRoomFinished: pult.notifyRoomFinished };
}

module.exports = { createTelegramRouter };
