require("dotenv").config();

const { createApp } = require("./app");
const { createMailer } = require("./lib/mailer");
const prisma = require("./config/prisma");
const { attachGames } = require("./games/registry");
const { adminEmails, isAdmin, ensureHostAccess, claimDemo } = require("./lib/access");
const { createLogins } = require("./lib/logins");
const { createGameReports } = require("./lib/gameReports");
const { createBot, renameBot } = require("./lib/telegram");
const { createRemoteUser, pultUrl } = require("./lib/telegramApp");

const isProduction = process.env.NODE_ENV === "production";
// Публічна адреса сайту: потрібна для посилань у листах. Railway підставляє свій домен автоматично.
const frontendUrl = process.env.FRONTEND_URL
  || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:5173");
const jwtSecret = process.env.JWT_SECRET;

if (isProduction && frontendUrl.startsWith("http://localhost")) {
  throw new Error("FRONTEND_URL must be set to the public site address (e.g. https://funhost.example.com) in production");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (see backend/.env.example)");
if (!jwtSecret || jwtSecret.length < 32) throw new Error("JWT_SECRET must be set and at least 32 characters long");

const mailer = createMailer({
  apiKey: process.env.RESEND_API_KEY,
  from: process.env.MAIL_FROM || "Event Space <onboarding@resend.dev>",
  frontendUrl,
});

const admins = adminEmails();
const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const telegramWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
// PAYMENTS_ADMIN_ONLY=1: кнопки оплати бачать лише адміністратори (перевірка з тестовим ключем).
const paymentsAdminOnly = process.env.PAYMENTS_ADMIN_ONLY === "1";
// Продавець у «Умовах»: адреса й код ФОП не зберігаються в коді, бо репозиторій публічний.
const env = (name) => (process.env[name] || "").trim();
const seller = { name: env("SELLER_NAME"), taxId: env("SELLER_TAX_ID"), address: env("SELLER_ADDRESS") };
const app = createApp({ prisma, mailer, jwtSecret, frontendUrl, isProduction, admins, telegramToken, telegramWebhookSecret, paymentsAdminOnly, seller });

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, (err) => {
  if (err) throw err;
  // Непередбачена помилка в одному місці не має зупиняти сервер: разом із ним зникли б усі ігри, які зараз ідуть.
  // Лише після запуску: сервер, який не зміг стартувати, має впасти, щоб хостинг лишив попередню версію.
  process.on("uncaughtException", (e) => console.error("непередбачена помилка:", e));
  process.on("unhandledRejection", (e) => console.error("непередбачена помилка:", e));
  console.log(`Event Space API running on http://localhost:${PORT}`);
});

// Гра «Гучні перегони» працює на тому ж сервері (вебсокет /ws/loud-races).
// Запускати гру може лише користувач з підтвердженою поштою та активним акаунтом.
const reports = createGameReports({ prisma, monitor: app.locals.monitor });
const gameHub = attachGames(server, {
  onReport: reports.save,
  jwtSecret,
  services: { prisma },
  remoteUser: createRemoteUser({ prisma, jwtSecret }),
  loginActive: createLogins({ prisma }).isActive,
  onEvent: (e) => {
    prisma.auditLog.create({
      data: { userId: e.userId || null, action: `game.${e.type}`, metadata: { game: e.game, demo: Boolean(e.demo), players: e.players, room: e.room, sec: e.sec } },
    }).catch(() => {});
    // Пульт у Telegram: якщо гру запустив користувач із привʼязаним Telegram, надсилаємо йому
    // сповіщення з кнопкою «Відкрити пульт», а коли ведучий закриває сторінку гри (і не повертається ~20с) — повідомлення, що гру завершено.
    if (e.userId && e.room && (e.type === "room_created" || e.type === "host_left")) {
      prisma.user.findUnique({ where: { id: e.userId }, select: { telegramChatId: true } })
        .then((u) => {
          if (!(u && u.telegramChatId)) return;
          if (e.type === "room_created" && app.locals.notifyRoomCreated) app.locals.notifyRoomCreated(e.game, e.room, e.userId, u.telegramChatId);
          if (e.type === "host_left" && app.locals.notifyRoomFinished) app.locals.notifyRoomFinished(e.game, e.room, e.userId, u.telegramChatId);
        })
        .catch(() => {});
    }
  },
  frontendUrl,
  canHost: async (userId) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!(user && user.status === "ACTIVE" && user.emailVerifiedAt)) return false;
    if (isAdmin(user, admins)) return true;
    if (await ensureHostAccess(prisma, userId)) return true;
    // Без підписки: одноразове демо на 5 хвилин.
    const until = await claimDemo(prisma, userId);
    return until ? { demoUntil: until.getTime() } : false;
  },
});
app.locals.findRoom = gameHub.findRoom;
app.locals.gameStats = gameHub.stats;
app.locals.gameHub = gameHub;
gameHub.handoff.start();
reports.start(gameHub);

// Оновлення сайту: Railway запускає новий сервер, а цьому надсилає SIGTERM. Передаємо ігри й лише тоді зупиняємось.
const drainMs = (Number(process.env.RAILWAY_DEPLOYMENT_DRAINING_SECONDS) || 10) * 1000;
let stopping = false;
process.on("SIGTERM", async () => {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(0), drainMs * 0.95);
  reports.stop();
  await gameHub.handoff.leave(drainMs);
  await Promise.race([reports.flush(), new Promise((r) => setTimeout(r, 2000))]); // ігри, які закрили щойно
  server.close(() => process.exit(0)); // запити, які вже почалися, доробляємо
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 3000);
});
app.locals.monitor.start();
require("./lib/eventGuests").startPurge(prisma);
require("./lib/dj").startPurge(prisma);
app.locals.djFiles.start();
app.locals.accessReminders.start();
app.locals.payments.start(); // оплати, про які WayForPay не зміг повідомити (наприклад, під час перезапуску)
app.locals.djNotifier.sweep(); // повідомлення, які не встигли піти до перезапуску

// Вебхук реєструємо автоматично лише в проді (потрібна публічна https-адреса).
if (isProduction && telegramToken) {
  const bot = createBot({ token: telegramToken });
  bot.setWebhook(`${frontendUrl}/api/telegram/webhook`, telegramWebhookSecret)
    .then((ok) => console.log(ok !== null ? "Telegram webhook встановлено" : "Telegram webhook: не вдалося встановити"));
  // Кнопка «Пульт» біля поля вводу в чаті з ботом: відкриває список запущених ігор.
  const url = pultUrl(frontendUrl);
  if (url) bot.call("setChatMenuButton", { menu_button: { type: "web_app", text: "Пульт", web_app: { url } } });
  renameBot(bot).catch((e) => console.error("telegram:rename", e.message));
}
