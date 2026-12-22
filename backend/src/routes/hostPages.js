const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { createRequireAuth } = require("../middleware/requireAuth");
const { hostPageSchema, publicPage, ensurePage, findPublicPage } = require("../lib/hostPage");
const { DEMO_COOKIE, COOLDOWN_MS, claim } = require("../lib/guestDemo");
const { listCatalogGames } = require("../modules/catalog/repository");

// Сторінки ведучих для замовників. /mine — конструктор (лише власник), решта — публічне.
function createHostPagesRouter({ prisma, jwtSecret, isProduction = false, listGames = listCatalogGames }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const requireVerified = (req, res, next) => (req.user.emailVerifiedAt ? next() : res.status(403).json({ error: "Спершу підтвердьте пошту — лист уже у вашій скриньці.", code: "unverified" }));

  // Відкрили конструктор: сторінка (і постійне посилання) створюється, якщо її ще немає.
  router.post("/mine", requireAuth, requireVerified, async (req, res) => {
    res.json({ page: publicPage(await ensurePage(prisma, req.user)) });
  });

  router.put("/mine", requireAuth, requireVerified, async (req, res) => {
    const parsed = hostPageSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Перевірте поля" });
    await ensurePage(prisma, req.user);
    const page = await prisma.hostPage.update({ where: { userId: req.user.id }, data: parsed.data });
    res.json({ page: publicPage(page) });
  });

  router.get("/:slug", async (req, res) => {
    const page = await findPublicPage(prisma, req.params.slug);
    if (!page) return res.status(404).json({ error: "Сторінку не знайдено" });
    res.set("Cache-Control", "no-store").json({ page: publicPage(page) });
  });

  // Запасний ліміт на адресу, якщо хтось чистить cookie, щоб грати безкоштовно.
  const demoLimiter = rateLimit({ windowMs: COOLDOWN_MS, limit: 40, standardHeaders: true, legacyHeaders: false,
    message: { error: "На сьогодні демо вичерпано. Спробуйте завтра." } });

  router.post("/:slug/demo", demoLimiter, async (req, res) => {
    const page = await findPublicPage(prisma, req.params.slug);
    if (!page) return res.status(404).json({ error: "Сторінку не знайдено" });
    const game = String(req.body?.game || "");
    const { games } = await listGames();
    if (!games.some((g) => g.id === game) || (page.hiddenGames || []).includes(game)) return res.status(404).json({ error: "Гру не знайдено" });
    const result = claim(req.cookies?.[DEMO_COOKIE], jwtSecret, game);
    if (!result.token) return res.status(429).json({ error: "Цю гру ви сьогодні вже дивились. Демо знову відкриється завтра.", retryAt: new Date(result.retryAt) });
    res.cookie(DEMO_COOKIE, result.token, { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: COOLDOWN_MS, path: "/" });
    res.json({ url: `/games/${game}/host.html?demo=${page.slug}` });
  });

  return router;
}

module.exports = { createHostPagesRouter };
