const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { createAuthRouter } = require("./routes/auth");
const { createPaymentsRouter } = require("./routes/payments");
const { createPayments } = require("./lib/payments");
const { createWayForPay } = require("./lib/wayforpay");
const { createAdminRouter } = require("./routes/admin");
const { createTelegramRouter } = require("./routes/telegram");
const { createChannelRouter } = require("./routes/channel");
const { createChannels } = require("./lib/channel");
const { createBot } = require("./lib/telegram");
const { createMonitor } = require("./lib/monitor");
const { createQuizzesRouter } = require("./routes/quizzes");
const { createCeremoniesRouter } = require("./routes/ceremonies");
const { createTimingsRouter } = require("./routes/timings");
const { createEventGuestsRouter } = require("./routes/eventGuests");
const { createDjRouter } = require("./routes/dj");
const { createDjFormsRouter } = require("./routes/djForms");
const { createNotifier } = require("./lib/djForm");
const { createAccessReminders } = require("./lib/accessReminders");
const { createMusic } = require("./lib/music");
const { createStorage } = require("./lib/storage");
const { createDjFiles } = require("./lib/djFiles");
const { createPartnerNews } = require("./lib/partnerNews");
const { createReferralsRouter } = require("./routes/referrals");
const { createPromosAdminRouter } = require("./routes/promos");
const { createFinanceRouter } = require("./routes/finance");
const { createNewsRouter, createNewsAdminRouter } = require("./routes/news");
const { createHostPagesRouter } = require("./routes/hostPages");
const { findPublicPage, withMeta, replaceMeta, SAMPLE_SLUG } = require("./lib/hostPage");
const { createMomentExamplesRouter } = require("./routes/momentExamples");
const { getExample } = require("./lib/momentExamples");
const catalogRouter = require("./modules/catalog/catalog");

// Сторінки ігор мають власні вбудовані скрипти та шрифти, тому для /games/ CSP м'якша.
const gameHelmet = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'", "ws:", "wss:"],
      frameAncestors: ["'self'"],
    },
  },
});
// Обкладинки пісень (розділ «Для діджея») приходять із каталогів Deezer та Apple.
const covers = ["https://*.dzcdn.net", "https://*.mzstatic.com"];
// Власні пісні в анкетах: браузер надсилає їх прямо у сховище й звідти ж слухає.
const siteHelmetFor = (origin) => helmet({ contentSecurityPolicy: { directives: { imgSrc: ["'self'", "data:", ...covers], ...(origin && { connectSrc: ["'self'", origin], mediaSrc: ["'self'", origin] }) } } });
// Пульт у Telegram: скрипт застосунків бере з telegram.org.
const tgHelmet = helmet({
  frameguard: false, // Telegram у браузері показує пульт у рамці; дозволені адреси перелічено у frameAncestors
  contentSecurityPolicy: { directives: { scriptSrc: ["'self'", "https://telegram.org"], imgSrc: ["'self'", "data:", ...covers], connectSrc: ["'self'", "ws:", "wss:"], frameAncestors: ["'self'", "https://web.telegram.org"] } },
});
// Великий екран діджея: власне відео з комп'ютера відкривається як blob:.
const djHelmet = helmet({ contentSecurityPolicy: { directives: { imgSrc: ["'self'", "data:", "blob:", ...covers], mediaSrc: ["'self'", "blob:"] } } });

// База не відповіла вчасно або з'єднання з нею обірвалося: це тимчасово, тож і відповідь інша, ніж для помилки в коді.
const DB_DOWN_CODES = ["P1001", "P1002", "P1008", "P1017", "P2024", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT"];
const DB_DOWN_TEXT = /query read timeout|connection timeout|timeout exceeded when trying to connect|connection terminated/i;
const isDbDown = (err) => DB_DOWN_CODES.includes(err?.code) || DB_DOWN_TEXT.test(`${err?.message} ${err?.cause?.message || ""}`);

function createApp({ prisma, mailer, jwtSecret, frontendUrl, isProduction = false, staticDir, admins = [], telegramToken, telegramWebhookSecret, telegramApi, music = createMusic(), storage = createStorage(), wayforpay = createWayForPay(), paymentsAdminOnly = false, seller = {} }) {
  const siteHelmet = siteHelmetFor(storage.origin);
  const app = express();
  const bot = createBot({ token: telegramToken, api: telegramApi });
  const channels = createChannels({ prisma, bot });
  // Ігри підключає server.js ПІСЛЯ createApp (потрібен http.Server) — тому пульт у боті
  // звертається до app.locals.gameHub лише в момент виклику, а не одразу при створенні.
  const gameHubProxy = {
    get: (id) => (app.locals.gameHub ? app.locals.gameHub.get(id) : undefined),
    roomsOf: (userId) => (app.locals.gameHub ? app.locals.gameHub.roomsOf(userId) : []),
    openReports: () => (app.locals.gameHub ? app.locals.gameHub.openReports() : []),
    dropRemotes: (userId) => { if (app.locals.gameHub) app.locals.gameHub.dropRemotes(userId); },
  };

  if (isProduction) app.set("trust proxy", 1);
  // Моніторинг: лічильники запитів; ігрову статистику підставляє server.js (app.locals.gameStats).
  const monitor = createMonitor({ prisma, getGameStats: () => (app.locals.gameStats ? app.locals.gameStats() : { total: { rooms: 0, hosts: 0, players: 0, sockets: 0 }, byGame: {} }) });
  app.locals.monitor = monitor;
  app.use(monitor.middleware);
  app.use((req, res, next) => (req.path.startsWith("/games/") ? gameHelmet : req.path.startsWith("/tg/") ? tgHelmet : req.path.startsWith("/dj/screen") ? djHelmet : siteHelmet)(req, res, next));
  app.use(cors({ origin: frontendUrl, credentials: true }));
  app.use(cookieParser());
  // Вікторини мають більші тіла запитів (до 20 запитань), тому підключені до загального парсера JSON.
  app.use("/api/quizzes", express.json({ limit: "64kb" }), createQuizzesRouter({ prisma, jwtSecret }));
  app.use("/api/ceremonies", express.json({ limit: "8mb" }), createCeremoniesRouter({ prisma, jwtSecret }));
  app.use("/api/moment-examples", createMomentExamplesRouter({ prisma, jwtSecret }));
  app.use("/api/timings", express.json({ limit: "512kb" }), createTimingsRouter({ prisma, jwtSecret, admins }));
  app.use("/api/event-guests", express.json({ limit: "80kb" }), createEventGuestsRouter({ prisma, jwtSecret, admins, gameHub: { get: (id) => gameHubProxy.get(id) } }));
  app.use("/api/admin/channel/races", createChannelRouter({ prisma, jwtSecret, admins, channel: channels.races }));
  app.use("/api/admin/channel", createChannelRouter({ prisma, jwtSecret, admins, channel: channels.main }));
  const payments = createPayments({ prisma, provider: wayforpay, mailer, frontendUrl, partnerNews: createPartnerNews({ prisma, bot, frontendUrl }) });
  app.locals.payments = payments;
  app.use("/api/payments", createPaymentsRouter({ prisma, jwtSecret, admins, payments, adminOnly: paymentsAdminOnly }));
  app.use("/api/dj/a", express.json({ limit: "40kb" })); // замовник може вставити довгий список пісень
  app.use(express.json({ limit: "10kb" }));

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", platform: "Event Space", message: "API is running", storage: storage.status });
  });

  // Приєднання за кодом: який грі належить відкрита кімната (без жодних даних про гравців).
  app.get("/api/rooms/:code", async (req, res) => {
    const code = String(req.params.code || "").replace(/\D/g, "");
    // Одразу після оновлення сайту кімната може ще переїжджати на цей сервер.
    if (code.length === 6) await app.locals.gameHub?.handoff?.awaitRoom(code, () => app.locals.findRoom(code));
    const game = code.length === 6 && app.locals.findRoom ? app.locals.findRoom(code) : null;
    if (!game) return res.status(404).json({ error: "Гру з таким кодом не знайдено" });
    const info = require("./games/registry").games.find((g) => g.id === game)?.publicInfo;
    res.json({ ...(info && gameHubProxy.get(game)?.peek(code, info)), game, code });
  });

  // Фото-аватарки «Стіни вітань»: лише з пам'яті, до 24 годин, без жодних слідів на диску чи в базі.
  app.get("/api/wall-photo/:room/:id", (req, res) => {
    const buf = require("./games/greetings-wall/game").getPhoto(req.params.room, req.params.id);
    if (!buf) return res.status(404).end();
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(buf);
  });

  // Фото гостей «Лови мить»: лише з пам'яті, до 24 годин.
  app.get("/api/moment-photo/:room/:id", (req, res) => {
    const buf = require("./games/catch-moment/game").getPhoto(req.params.room, req.params.id);
    if (!buf) return res.status(404).end();
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(buf);
  });

  // Фото-приклад «Повтори фото» для гостей і пульта: лише поки відкрита кімната, у якій він є.
  app.get("/api/moment-example/:room/:id", async (req, res) => {
    const id = String(req.params.id), game = require("./games/catch-moment/game");
    const ok = gameHubProxy.get(game.id)?.peek(req.params.room, (r) => game.hasExample(r, id));
    const buf = ok && await getExample(prisma, id);
    if (!buf) return res.status(404).end();
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(buf);
  });

  // Фото гостей «Ялинки гостей»: лише з пам'яті, до 24 годин. ?big=1 — велике фото для появи на екрані.
  app.get("/api/tree-photo/:room/:id", (req, res) => {
    const buf = require("./games/photo-tree/game").getPhoto(req.params.room, req.params.id, req.query.big === "1");
    if (!buf) return res.status(404).end();
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(buf);
  });

  // Публічно: продавець для сторінки «Умови». Дані беруться зі змінних SELLER_*, а не з коду.
  app.get("/api/seller", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ seller: { name: seller.name || "", taxId: seller.taxId || "", address: seller.address || "" } });
  });

  // Публічно: яка тема оформлення сайту зараз увімкнена (її міняє адмін).
  app.get("/api/site-theme", async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ theme: await require("./lib/siteTheme").getSiteTheme(prisma) });
  });

  app.use("/api/games", catalogRouter);
  const hostPages = createHostPagesRouter({ prisma, jwtSecret, isProduction, admins });
  app.use("/api/host-pages", hostPages.router);
  app.get("/demo/:game", ...hostPages.openDemo);
  app.locals.djNotifier = createNotifier({ prisma, bot, frontendUrl });
  app.locals.accessReminders = createAccessReminders({ prisma, bot, frontendUrl, admins });
  app.locals.djFiles = createDjFiles({ prisma, storage, jwtSecret });
  app.use("/api/dj", createDjFormsRouter({ prisma, jwtSecret, admins, music, notifier: app.locals.djNotifier, files: app.locals.djFiles }));
  app.use("/api/dj", createDjRouter({ prisma, jwtSecret, admins, bot, music, isProduction, frontendUrl }));
  app.use("/api/auth", createAuthRouter({ prisma, mailer, jwtSecret, isProduction, admins, gameHub: gameHubProxy }));
  const referrals = createReferralsRouter({ prisma, jwtSecret, admins, frontendUrl, isProduction });
  app.use("/api/referrals", referrals.router);
  app.use("/api/admin/referrals", referrals.adminRouter);
  app.use("/api/news", createNewsRouter({ prisma, jwtSecret }));
  app.use("/api/admin/news", createNewsAdminRouter({ prisma, jwtSecret, admins }));
  app.use("/api/admin/promos", createPromosAdminRouter({ prisma, jwtSecret, admins }));
  app.use("/api/admin/finance", createFinanceRouter({ prisma, jwtSecret, admins }));
  app.use("/api/admin", createAdminRouter({ prisma, jwtSecret, admins, monitor, gameHub: gameHubProxy }));
  const tg = createTelegramRouter({ prisma, jwtSecret, bot, botToken: telegramToken, gameHub: gameHubProxy, frontendUrl, webhookSecret: telegramWebhookSecret, admins, channels: Object.values(channels) });
  app.use("/api/telegram", tg.router);
  app.locals.notifyRoomCreated = tg.notifyRoomCreated;
  app.locals.notifyRoomFinished = tg.notifyRoomFinished;

  app.use("/api", (req, res) => res.status(404).json({ error: "Не знайдено" }));

  // Сюди WayForPay повертає покупця після оплати (зазвичай методом POST).
  app.all("/pay/:id", (req, res) => res.redirect(303, `/#payment?id=${encodeURIComponent(req.params.id)}`));

  // Реферальне посилання ведучого: запам'ятовуємо його й відкриваємо головну.
  app.get("/r/:code", referrals.openLink);
  app.get("/", referrals.keepLink);

  // Збірка сайту (frontend/dist): у production бекенд віддає і сам сайт, і сторінки ігор з одного домену.
  const dist = staticDir || path.join(__dirname, "..", "..", "frontend", "dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { setHeaders: (res, file) => {
      if (file.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
    } }));
    // QR-код свята для гостей: коротка адреса на анкету гри «Хто серед нас».
    app.get("/g/:token", (req, res) => res.redirect(302, `/games/who-among-us/play.html?e=${encodeURIComponent(req.params.token)}`));
    // QR-код діджея: легка сторінка без основного сайту, щоб швидко відкривалась у переповненій залі.
    app.get("/q/:code", (req, res) => res.set({ "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" }).sendFile(path.resolve(dist, "dj", "guest.html")));
    // Музична анкета для замовника діджея: посилання особисте, тож без пошуковиків.
    app.get("/a/pryklad", async (req, res) => {
      const html = await fs.promises.readFile(path.join(dist, "index.html"), "utf8");
      res.set("Cache-Control", "no-cache").type("html").send(replaceMeta(html, "<title>Анкета для замовника діджея: приклад</title>\n    <meta property=\"og:title\" content=\"Анкета для замовника діджея: спробуйте\" />"));
    });
    app.get("/a/:code", (req, res) => res.set({ "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" }).sendFile(path.resolve(dist, "dj", "form.html")));
    // Таймінг за посиланням: не для пошуковиків, без подробиць у попередньому перегляді.
    app.get("/t/:token", async (req, res) => {
      const html = await fs.promises.readFile(path.join(dist, "index.html"), "utf8");
      res.set({ "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" }).type("html").send(replaceMeta(html, "<title>Програма свята</title>\n    <meta property=\"og:title\" content=\"Програма свята\" />"));
    });
    // Сторінка ведучого для замовника: той самий сайт, але з ім'ям ведучого в попередньому перегляді посилання.
    app.get("/p/:slug", async (req, res) => {
      const html = await fs.promises.readFile(path.join(dist, "index.html"), "utf8");
      const found = await findPublicPage(prisma, req.params.slug, admins);
      const page = found?.frozen ? null : found; // заморожену сторінку в попередньому перегляді не показуємо
      res.status(page || req.params.slug === SAMPLE_SLUG ? 200 : 404).set("Cache-Control", "no-cache").type("html").send(page ? withMeta(html, page, frontendUrl) : replaceMeta(html, "<title>Event Space — Ігрова платформа</title>"));
    });
  }

  // Помилка в адресі: замість службового «Cannot GET» людина бачить пояснення й дорогу на сайт.
  app.use((req, res, next) => {
    if (req.method !== "GET" || !String(req.get("accept")).includes("text/html")) return next();
    res.status(404).set("Cache-Control", "no-cache").type("html").send('<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Сторінку не знайдено — Event Space</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#10101c;color:#fff;font:18px/1.6 system-ui,sans-serif"><main style="max-width:460px;padding:24px;text-align:center"><h1 style="font-size:28px;margin:0 0 12px">Сторінку не знайдено</h1><p>Перевірте адресу або почніть із головної.</p><p><a style="color:#cbb6ff" href="/">На сайт Event Space</a></p><p><a style="color:#cbb6ff" href="/#join">Ввести код гри</a></p></main></body></html>');
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Некоректний JSON" });
    console.error(err);
    if (isDbDown(err)) return res.status(503).json({ error: "Сервер тимчасово не відповідає. Спробуйте за хвилину." });
    res.status(500).json({ error: "Внутрішня помилка сервера" });
  });

  return app;
}

module.exports = { createApp };
