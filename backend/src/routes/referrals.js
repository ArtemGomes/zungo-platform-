// Реферальна система: перехід за посиланням, кабінет партнера й керування посиланнями в адмінці.
const express = require("express");
const { z } = require("zod");
const { createRequireAuth } = require("../middleware/requireAuth");
const { isAdmin } = require("../lib/access");
const R = require("../lib/referrals");

const name = z.string({ error: "Вкажіть ім’я ведучого" }).trim().min(2, "Вкажіть ім’я ведучого").max(60, "Ім’я занадто довге");
const email = z.union([z.literal("").transform(() => null), z.string().trim().toLowerCase().max(254).email("Некоректна електронна пошта")], { error: "Некоректна електронна пошта" });
const createSchema = z.object({ name, email: email.default(null) });
const updateSchema = z.object({ name: name.optional(), email: email.optional(), isActive: z.boolean().optional() });

// Месенджери й соцмережі самі відкривають посилання заради картинки: це не перехід людини.
// Вбудовані браузери Telegram і Viber теж згадують назву програми, але не на початку рядка: це люди.
const BOT_RE = /bot|crawl|spider|preview|facebookexternalhit|^(whatsapp|viber|curl|wget)/i;

function createReferralsRouter({ prisma, jwtSecret, admins = [], frontendUrl, isProduction = false }) {
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const base = frontendUrl.replace(/\/$/, "");
  const urlOf = (link) => `${base}/r/${link.code}`;
  const remember = (res, link) => res.cookie(R.COOKIE_NAME, link.code, { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: R.COOKIE_TTL_MS, path: "/" });

  // /r/<code>. Код лишаємо й в адресі головної: Instagram відкриває сайт у своєму браузері без спільних cookie,
  // і якщо людина перейде звідти в Safari чи Chrome, посилання не загубиться (див. keepLink).
  async function openLink(req, res) {
    res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
    const link = await R.findActiveLink(prisma, req.params.code);
    if (!link) return res.redirect(302, "/");
    const human = req.method === "GET" && !BOT_RE.test(req.headers["user-agent"] || "");
    if (human && req.cookies?.[R.COOKIE_NAME] !== link.code) await prisma.referralLink.update({ where: { id: link.id }, data: { visits: { increment: 1 } } });
    remember(res, link);
    res.redirect(302, `/?r=${link.code}`);
  }

  async function keepLink(req, res, next) {
    const code = R.readCode(req.query.r);
    if (code && req.cookies?.[R.COOKIE_NAME] !== code) {
      const link = await R.findActiveLink(prisma, code);
      if (link) remember(res, link);
    }
    next();
  }

  const router = express.Router();
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  // Чи зарахується реєстрація в цьому браузері ведучому: тоді форма попереджає, що саме він побачить.
  router.get("/current", async (req, res) => res.json({ active: Boolean(await R.findActiveLink(prisma, req.cookies?.[R.COOKIE_NAME])) }));

  // Кабінет партнера. Для всіх інших link: null, і вкладки в кабінеті немає.
  router.get("/mine", requireAuth, async (req, res) => {
    const link = await R.linkOfPartner(prisma, req.user);
    if (!link) return res.json({ link: null });
    const people = await R.listPeople(prisma, [link.id]);
    const { signups, buyers, purchases } = R.totals(people);
    res.json({
      link: { url: urlOf(link), isActive: link.isActive, visits: link.visits },
      totals: { signups, buyers, purchases },
      people: people.filter((p) => p.emailVerifiedAt).map((p) => ({
        id: p.id, name: R.shortName(p.name), email: R.maskEmail(p.email), at: p.createdAt, purchases: p.purchases.map(({ kind, at }) => ({ kind, at })),
      })),
    });
  });

  const adminRouter = express.Router();
  adminRouter.use(requireAuth, (req, res, next) => {
    if (!isAdmin(req.user, admins)) return res.status(403).json({ error: "Недостатньо прав" });
    res.set("Cache-Control", "no-store");
    next();
  });

  // Після кожної дії віддаємо весь список: сторінка не вгадує, що змінилося.
  async function snapshot() {
    const links = await prisma.referralLink.findMany({ orderBy: { createdAt: "desc" }, include: { user: { select: { email: true } } } });
    const people = await R.listPeople(prisma, links.map((l) => l.id));
    return { links: links.map((l) => ({
      id: l.id, name: l.name, email: l.email, url: urlOf(l), isActive: l.isActive, visits: l.visits, createdAt: l.createdAt,
      openedBy: l.user?.email || null,
      totals: R.totals(people.filter((p) => p.referralLinkId === l.id)),
      people: people.filter((p) => p.referralLinkId === l.id).map((p) => ({ id: p.id, name: p.name, email: p.email, verified: Boolean(p.emailVerifiedAt), at: p.createdAt, purchases: p.purchases })),
    })) };
  }
  const parse = (schema, req, res) => {
    const r = schema.safeParse(req.body ?? {});
    if (!r.success) res.status(400).json({ error: r.error.issues[0].message });
    return r.success ? r.data : null;
  };
  // Пошта вже має посилання (P2002 — унікальність у базі).
  const save = async (res, status, action) => {
    try { await action(); } catch (e) {
      if (e.code !== "P2002") throw e;
      return res.status(409).json({ error: "Для цієї пошти вже є посилання. Оновіть сторінку й перевірте список." });
    }
    res.status(status).json(await snapshot());
  };

  adminRouter.get("/", async (req, res) => res.json(await snapshot()));

  adminRouter.post("/", async (req, res) => {
    const data = parse(createSchema, req, res);
    if (data) await save(res, 201, async () => prisma.referralLink.create({ data: { ...data, code: await R.freeCode(prisma, data.name) } }));
  });

  adminRouter.patch("/:id", async (req, res) => {
    const data = parse(updateSchema, req, res);
    if (!data) return;
    const link = await prisma.referralLink.findUnique({ where: { id: req.params.id } });
    if (!link) return res.status(404).json({ error: "Посилання не знайдено" });
    // Нова пошта означає інший акаунт: попередній більше не бачить цього кабінету.
    if (data.email !== undefined && data.email !== link.email) data.userId = null;
    await save(res, 200, () => prisma.referralLink.update({ where: { id: link.id }, data }));
  });

  return { router, adminRouter, openLink, keepLink };
}

module.exports = { createReferralsRouter };
