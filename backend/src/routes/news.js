// Новини сайту: вікно «Що нового» для ведучих, сторінка #news і керування в адмінці.
const express = require("express");
const { z } = require("zod");
const { createRequireAuth } = require("../middleware/requireAuth");
const { isAdmin } = require("../lib/access");

const text = (max, empty, long) => z.string({ error: empty }).trim().min(1, empty).max(max, long);
const optional = (max, long) => z.string().trim().max(max, long).nullish().transform((v) => v || null);
// Лише сторінки цього сайту (#cabinet, /games/…) або https.
const LINK = /^(#[\w-]|\/(?![/\\])|https:\/\/[^\s/])\S*$/;
const newsSchema = z.object({
  kind: z.enum(["GAME", "FEATURE", "FIX", "IMPORTANT"], { error: "Оберіть мітку новини" }),
  title: text(80, "Напишіть заголовок", "Заголовок занадто довгий: до 80 символів"),
  text: text(600, "Напишіть текст новини", "Текст занадто довгий: до 600 символів"),
  linkText: optional(40, "Напис на кнопці занадто довгий: до 40 символів"),
  linkUrl: optional(500, "Посилання занадто довге").refine((v) => !v || LINK.test(v), "Посилання має починатися з https:// або з # чи / для сторінки сайту"),
}).refine((n) => Boolean(n.linkText) === Boolean(n.linkUrl), "Для кнопки потрібні і напис, і посилання");

const view = (n) => ({ id: n.id, kind: n.kind, title: n.title, text: n.text, linkText: n.linkText, linkUrl: n.linkUrl, image: n.image, publishedAt: n.publishedAt });
const MAX_UNSEEN = 20; // решта є на сторінці «Що нового»
const published = (prisma, take) => prisma.siteNews.findMany({ where: { publishedAt: { not: null } }, orderBy: { publishedAt: "desc" }, take });

function createNewsRouter({ prisma, jwtSecret }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });

  router.get("/", async (req, res) => {
    res.set("Cache-Control", "no-cache");
    res.json({ news: (await published(prisma, 50)).map(view) });
  });

  // Усе, що вийшло після останнього перегляду. Те, що вийшло до реєстрації, для людини не нове.
  router.get("/unseen", requireAuth, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const since = new Date(Math.max(new Date(req.user.newsSeenAt || 0), new Date(req.user.createdAt)));
    const where = { publishedAt: { gt: since } };
    const [items, total] = await Promise.all([prisma.siteNews.findMany({ where, orderBy: { publishedAt: "desc" }, take: MAX_UNSEEN }), prisma.siteNews.count({ where })]);
    res.json({ items: items.map(view), total });
  });

  // id: найсвіжіша з показаних новин. Разом із нею прочитаними стають усі попередні.
  router.post("/seen", requireAuth, async (req, res) => {
    const item = await prisma.siteNews.findUnique({ where: { id: String(req.body?.id || "") } });
    const at = item?.publishedAt;
    if (at && !(req.user.newsSeenAt >= at)) await prisma.user.update({ where: { id: req.user.id }, data: { newsSeenAt: at } });
    res.json({ ok: true });
  });

  return router;
}

function createNewsAdminRouter({ prisma, jwtSecret, admins = [] }) {
  const router = express.Router();
  router.use(createRequireAuth({ prisma, jwtSecret }), (req, res, next) => {
    if (!isAdmin(req.user, admins)) return res.status(403).json({ error: "Недостатньо прав" });
    res.set("Cache-Control", "no-store");
    next();
  });

  // Після кожної дії віддаємо весь список: сторінка не вгадує, що змінилося.
  const list = async (res, status = 200) => res.status(status).json({ news: (await prisma.siteNews.findMany({ orderBy: { createdAt: "desc" }, take: 200 })).map(view) });
  const parse = (req, res) => {
    const r = newsSchema.safeParse(req.body ?? {});
    if (!r.success) res.status(400).json({ error: r.error.issues[0].message });
    return r.success ? r.data : null;
  };
  const find = async (req, res) => {
    const item = await prisma.siteNews.findUnique({ where: { id: req.params.id } });
    if (!item) res.status(404).json({ error: "Новину не знайдено. Оновіть сторінку." });
    return item;
  };

  router.get("/", (req, res) => list(res));
  router.post("/", async (req, res) => {
    const data = parse(req, res); if (!data) return;
    await prisma.siteNews.create({ data });
    await list(res, 201);
  });
  router.put("/:id", async (req, res) => {
    const data = parse(req, res); if (!data) return;
    const item = await find(req, res); if (!item) return;
    await prisma.siteNews.update({ where: { id: item.id }, data });
    await list(res);
  });
  router.post("/:id/publish", async (req, res) => {
    const item = await find(req, res); if (!item) return;
    if (!item.publishedAt) await prisma.siteNews.update({ where: { id: item.id }, data: { publishedAt: new Date() } });
    await list(res);
  });
  router.post("/:id/hide", async (req, res) => {
    const item = await find(req, res); if (!item) return;
    await prisma.siteNews.update({ where: { id: item.id }, data: { publishedAt: null } });
    await list(res);
  });
  router.delete("/:id", async (req, res) => {
    const item = await find(req, res); if (!item) return;
    await prisma.siteNews.delete({ where: { id: item.id } });
    await list(res);
  });
  return router;
}

module.exports = { createNewsRouter, createNewsAdminRouter };
