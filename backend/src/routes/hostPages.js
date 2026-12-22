const express = require("express");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { createRequireAuth } = require("../middleware/requireAuth");
const { hostPageSchema, publicPage, ensurePage, findPublicPage } = require("../lib/hostPage");
const { hasPaidAccess } = require("../lib/access");
const { DEMO_COOKIE, COOLDOWN_MS, claim, createNetworkLimit } = require("../lib/guestDemo");
const { listCatalogGames } = require("../modules/catalog/repository");

// Замовнику не кажемо про оплату: це справа ведучого.
const FROZEN = { error: "Сторінка тимчасово недоступна. Зв’яжіться з ведучим напряму.", code: "frozen" };

// Railway записує справжню адресу відвідувача в X-Real-IP (підробити не можна: край перезаписує заголовок).
// req.ip там може виявитися спільним для всіх, а з лімітом на мережу це заблокувало б усіх одразу.
const networkKey = (req) => ipKeyGenerator((req.app.get("trust proxy") && req.get("x-real-ip")) || req.ip);

// Сторінки ведучих для замовників. /mine — конструктор (лише власник), решта — публічне.
function createHostPagesRouter({ prisma, jwtSecret, isProduction = false, admins = [], listGames = listCatalogGames }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const requireVerified = (req, res, next) => (req.user.emailVerifiedAt ? next() : res.status(403).json({ error: "Спершу підтвердьте пошту — лист уже у вашій скриньці.", code: "unverified" }));

  // Сторінка входить в оплачений доступ (зокрема ще не початий «день»). Коли доступ закінчується, сторінка заморожується (findPublicPage).
  const requirePaid = async (req, res, next) => {
    return (await hasPaidAccess(prisma, req.user, admins)) ? next() : res.status(403).json({ error: "Сторінка для замовників доступна з будь-яким тарифом.", code: "payment" });
  };

  // Відкрили конструктор: сторінка (і постійне посилання) створюється, якщо її ще немає.
  router.post("/mine", requireAuth, requireVerified, requirePaid, async (req, res) => {
    res.json({ page: publicPage(await ensurePage(prisma, req.user)) });
  });

  router.put("/mine", requireAuth, requireVerified, requirePaid, async (req, res) => {
    const parsed = hostPageSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Перевірте поля" });
    await ensurePage(prisma, req.user);
    const page = await prisma.hostPage.update({ where: { userId: req.user.id }, data: parsed.data });
    res.json({ page: publicPage(page) });
  });

  router.get("/:slug", async (req, res) => {
    const page = await findPublicPage(prisma, req.params.slug, admins);
    if (!page) return res.status(404).json({ error: "Сторінку не знайдено" });
    if (page.frozen) return res.status(403).json(FROZEN);
    res.set("Cache-Control", "no-store").json({ page: publicPage(page) });
  });

  // Захист від частих запитів; сам ліміт демо на мережу рахує network (лише нові запуски, не оновлення сторінки).
  const demoLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, keyGenerator: networkKey, standardHeaders: true, legacyHeaders: false,
    message: { error: "Забагато спроб. Спробуйте пізніше." } });
  const network = createNetworkLimit();

  router.post("/:slug/demo", demoLimiter, async (req, res) => {
    const page = await findPublicPage(prisma, req.params.slug, admins);
    if (!page) return res.status(404).json({ error: "Сторінку не знайдено" });
    if (page.frozen) return res.status(403).json(FROZEN);
    const game = String(req.body?.game || "");
    const { games } = await listGames();
    if (!games.some((g) => g.id === game) || (page.hiddenGames || []).includes(game)) return res.status(404).json({ error: "Гру не знайдено" });
    const result = claim(req.cookies?.[DEMO_COOKIE], jwtSecret, game);
    if (!result.token) return res.status(429).json({ error: "Цю гру ви сьогодні вже дивились. Демо знову відкриється завтра.", retryAt: new Date(result.retryAt) });
    if (result.fresh && !network.take(networkKey(req))) return res.status(429).json({ error: "На сьогодні демо з вашої мережі вичерпано. Спробуйте завтра або попросіть ведучого показати гру наживо." });
    res.cookie(DEMO_COOKIE, result.token, { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: COOLDOWN_MS, path: "/" });
    res.json({ url: `/games/${game}/host.html?demo=${page.slug}` });
  });

  return router;
}

module.exports = { createHostPagesRouter };
