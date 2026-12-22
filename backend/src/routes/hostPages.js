const express = require("express");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { createRequireAuth } = require("../middleware/requireAuth");
const { hostPageSchema, publicPage, ensurePage, findPublicPage } = require("../lib/hostPage");
const { hasPaidAccess } = require("../lib/access");
const { DEMO_COOKIE, COOLDOWN_MS, claim, createNetworkLimit } = require("../lib/guestDemo");
const { SAMPLE_SLUG } = require("../lib/hostPage");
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
    startDemo(req, res, game, page.slug, (status, body) => res.status(status).json(body), (url) => res.json({ url }));
  });

  function startDemo(req, res, game, slug, refuse, open) {
    const result = claim(req.cookies?.[DEMO_COOKIE], jwtSecret, game);
    if (!result.token) return refuse(429, { error: "Цю гру ви сьогодні вже дивились. Демо знову відкриється завтра.", retryAt: new Date(result.retryAt) });
    if (result.fresh && !network.take(networkKey(req))) return refuse(429, { error: "На сьогодні демо з вашої мережі вичерпано. Спробуйте завтра або попросіть ведучого показати гру наживо." });
    res.cookie(DEMO_COOKIE, result.token, { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: COOLDOWN_MS, path: "/" });
    open(`/games/${game}/host.html?demo=${slug}`);
  }

  // Пряме посилання на демо (/demo/<гра>) для кнопок у Telegram: одразу відкриває гру, без акаунта.
  // Вихід із гри веде на сторінку-приклад з усіма іграми. Ліміти ті самі, що й на сторінках ведучих.
  const openDemo = [demoLimiter, async (req, res) => {
    const { games } = await listGames(), game = games.find((g) => g.id === req.params.game);
    res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
    const refuse = (status, { error }) => res.status(status).type("html").send(`<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Демо FunHost</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#10101c;color:#fff;font:18px/1.6 system-ui,sans-serif"><main style="max-width:460px;padding:24px;text-align:center"><p>${error}</p><p><a style="color:#cbb6ff" href="/p/${SAMPLE_SLUG}">Подивитися інші ігри</a></p><p><a style="color:#cbb6ff" href="/">На сайт FunHost</a></p></main></body></html>`);
    if (!game) return refuse(404, { error: "Такої гри немає." });
    startDemo(req, res, game.id, SAMPLE_SLUG, refuse, (url) => res.redirect(302, url));
  }];

  return { router, openDemo };
}

module.exports = { createHostPagesRouter };
