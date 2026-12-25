const express = require("express");
const { z } = require("zod");
const { createRequireAuth } = require("../middleware/requireAuth");
const { collectStats } = require("../lib/stats");
const { SITE_THEMES, getSiteTheme, setSiteTheme } = require("../lib/siteTheme");
const { countLogins, listLogins } = require("../lib/logins");
const { PLANS, isAdmin, listSubscriptions, summarize, grant, revoke } = require("../lib/access");

const { listReports } = require("../lib/gameReports");
const { GAME_NAMES } = require("../lib/gameNames");

const grantSchema = z.object({ kind: z.enum(Object.keys(PLANS)) });

function view(user, subs) {
  const a = summarize(subs);
  return {
    id: user.id, email: user.email, name: user.name, emailVerified: Boolean(user.emailVerifiedAt), status: user.status,
    createdAt: user.createdAt,
    access: { active: a.active, until: a.until, pendingDayPasses: a.pendingDayPasses },
    subscriptions: subs.filter((s) => s.status === "ACTIVE" || s.status === "PENDING").map((s) => ({
      id: s.id, kind: s.plan?.interval, status: s.status, startsAt: s.startsAt, endsAt: s.endsAt,
    })),
  };
}

function createAdminRouter({ prisma, jwtSecret, admins, monitor, gameHub }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  router.use(requireAuth, (req, res, next) => {
    if (!isAdmin(req.user, admins)) return res.status(403).json({ error: "Недостатньо прав" });
    next();
  });

  router.get("/site-theme", async (req, res) => res.json({ theme: await getSiteTheme(prisma), themes: SITE_THEMES }));
  router.post("/site-theme", async (req, res) => {
    const theme = req.body && req.body.theme;
    if (!SITE_THEMES.includes(theme)) return res.status(400).json({ error: "Невідома тема" });
    await setSiteTheme(prisma, theme, req.user.id, req.user.email);
    res.json({ theme });
  });

  // Моніторинг сервера (тільки для адміна). Вкладка опитує цей маршрут кожні кілька секунд.
  router.get("/monitor", async (req, res) => {
    if (!monitor) return res.status(404).json({ error: "Моніторинг недоступний" });
    res.set("Cache-Control", "no-store");
    res.json(await monitor.snapshot());
  });

  router.get("/stats", async (req, res) => {
    res.json(await collectStats(prisma));
  });

  // Журнал усіх проведених ігор, від найновіших. before: id останньої показаної гри.
  router.get("/games", async (req, res) => {
    const before = req.query.before ? String(req.query.before).slice(0, 60) : null;
    const game = GAME_NAMES[req.query.game] ? req.query.game : null;
    res.set("Cache-Control", "no-store");
    res.json(await listReports(prisma, { before, game, q: String(req.query.q || "").trim().slice(0, 100), guests: req.query.guests === "1" }, gameHub.openReports()));
  });

  // Модерація бібліотеки: зняти вікторину з публікації (вона лишається в автора як приватна).
  router.post("/quizzes/:id/unpublish", async (req, res) => {
    const quiz = await prisma.quiz.findUnique({ where: { id: req.params.id } });
    if (!quiz) return res.status(404).json({ error: "Вікторину не знайдено" });
    await prisma.quiz.update({ where: { id: quiz.id }, data: { isPublic: false, publishedAt: null } });
    await prisma.auditLog.create({ data: { userId: quiz.userId, action: "admin.quiz_unpublish", metadata: { quizId: quiz.id, by: req.user.email } } });
    res.json({ ok: true });
  });

  router.get("/users", async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 100);
    const users = await prisma.user.findMany({
      where: q ? { email: { contains: q, mode: "insensitive" } } : {},
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const logins = await countLogins(prisma, users.map((u) => u.id));
    const out = [];
    for (const u of users) out.push({ ...view(u, await listSubscriptions(prisma, u.id)), logins: logins.get(u.id) || 0 });
    res.json({ users: out });
  });

  // Активні входи акаунта та ігри, які він веде саме зараз (сторінка ведучого відкрита).
  router.get("/users/:id/logins", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const games = gameHub.roomsOf(req.params.id).filter((r) => r.laptop).map((r) => GAME_NAMES[r.game] || r.game);
    res.json({ logins: await listLogins(prisma, req.params.id), games });
  });

  router.post("/users/:id/grant", async (req, res) => {
    const parsed = grantSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Оберіть тип доступу: DAY, WEEK або MONTH" });
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) return res.status(404).json({ error: "Користувача не знайдено" });
    await grant(prisma, { userId: user.id, kind: parsed.data.kind, by: req.user.email });
    res.status(201).json({ user: view(user, await listSubscriptions(prisma, user.id)) });
  });

  router.post("/subscriptions/:id/revoke", async (req, res) => {
    const sub = await revoke(prisma, { subscriptionId: req.params.id, by: req.user.email });
    if (!sub) return res.status(404).json({ error: "Доступ не знайдено" });
    const user = await prisma.user.findUnique({ where: { id: sub.userId } });
    res.json({ user: view(user, await listSubscriptions(prisma, user.id)) });
  });

  return router;
}

module.exports = { createAdminRouter };
