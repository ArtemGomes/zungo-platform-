// Реферальна система: перехід за посиланням, кабінет партнера й керування посиланнями в адмінці.
const express = require("express");
const { z } = require("zod");
const { createRequireAuth } = require("../middleware/requireAuth");
const { PLANS, grant, isAdmin } = require("../lib/access");
const R = require("../lib/referrals");

const name = z.string({ error: "Вкажіть ім’я ведучого" }).trim().min(2, "Вкажіть ім’я ведучого").max(60, "Ім’я занадто довге");
const email = z.union([z.literal("").transform(() => null), z.string().trim().toLowerCase().max(254).email("Некоректна електронна пошта")], { error: "Некоректна електронна пошта" });
const percent = z.number({ error: "Вкажіть відсоток від 0 до 100" }).int("Відсоток має бути цілим числом").min(0, "Вкажіть відсоток від 0 до 100").max(100, "Вкажіть відсоток від 0 до 100");
const createSchema = z.object({ name, email: email.default(null), percent });
const payoutSchema = z.object({ amountUah: z.number({ error: "Вкажіть суму виплати" }).positive("Вкажіть суму виплати").max(1_000_000, "Сума завелика") });
const updateSchema = z.object({ name: name.optional(), email: email.optional(), percent: percent.optional(), isActive: z.boolean().optional() });

const accessSchema = z.object({ kind: z.enum(Object.keys(PLANS), { error: "Оберіть тариф" }) });
const payoutView = (p) => ({ id: p.id, amountKop: p.amountKop, kind: p.planKind || null, at: p.createdAt });

// Баланс під блокуванням рядка посилання: дві виплати водночас не витратять ті самі гроші.
async function lockedBalance(tx, linkId) {
  await tx.$queryRaw`SELECT id FROM "ReferralLink" WHERE id = ${linkId} FOR UPDATE`;
  return R.balance(await R.listPeople(tx, [linkId]), await tx.referralPayout.findMany({ where: { linkId } }));
}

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

  const parse = (schema, req, res) => {
    const r = schema.safeParse(req.body ?? {});
    if (!r.success) res.status(400).json({ error: r.error.issues[0].message });
    return r.success ? r.data : null;
  };

  const router = express.Router();
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  // Чи зарахується реєстрація в цьому браузері ведучому: тоді форма попереджає, що саме він побачить.
  router.get("/current", async (req, res) => res.json({ active: Boolean(await R.findActiveLink(prisma, req.cookies?.[R.COOKIE_NAME])) }));

  // Кабінет партнера. Для всіх інших link: null, і вкладки в кабінеті немає.
  router.get("/mine", requireAuth, async (req, res) => {
    const link = await R.linkOfPartner(prisma, req.user);
    res.json(link ? await partnerView(link) : { link: null });
  });

  // Партнер бере відсоток доступом: з доступної до виплати суми знімаємо ціну тарифу й одразу відкриваємо доступ.
  router.post("/mine/access", requireAuth, async (req, res) => {
    const data = parse(accessSchema, req, res);
    if (!data) return;
    const link = await R.linkOfPartner(prisma, req.user);
    if (!link) return res.status(404).json({ error: "Партнерського посилання немає" });
    const amountKop = PLANS[data.kind].priceUah * 100;
    const done = await prisma.$transaction(async (tx) => {
      if ((await lockedBalance(tx, link.id)).dueKop < amountKop) return false;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${req.user.id} FOR UPDATE`; // як в оплаті: періоди доступу не мають накластися
      await grant(tx, { userId: req.user.id, kind: data.kind, by: "Відсоток партнера" });
      const payout = await tx.referralPayout.create({ data: { linkId: link.id, amountKop, planKind: data.kind } });
      await tx.auditLog.create({ data: { userId: req.user.id, action: "referral.payout", metadata: { payoutId: payout.id, linkId: link.id, amountKop, kind: data.kind } } });
      return true;
    });
    if (!done) return res.status(400).json({ error: "До виплати поки менше, ніж коштує цей тариф" });
    res.status(201).json(await partnerView(link));
  });

  async function partnerView(link) {
    const people = await R.listPeople(prisma, [link.id]);
    const { signups, buyers, purchases } = R.totals(people);
    const payouts = await prisma.referralPayout.findMany({ where: { linkId: link.id }, orderBy: { createdAt: "desc" } });
    return {
      prices: Object.fromEntries(Object.entries(PLANS).map(([kind, p]) => [kind, p.priceUah])),
      link: { url: urlOf(link), isActive: link.isActive, visits: link.visits, percent: link.percent },
      balance: R.balance(people, payouts),
      payouts: payouts.map(payoutView),
      totals: { signups, buyers, purchases },
      people: people.filter((p) => p.emailVerifiedAt).map((p) => ({
        id: p.id, name: R.shortName(p.name), email: R.maskEmail(p.email), at: p.createdAt, purchases: p.purchases.map(({ kind, commissionKop, at }) => ({ kind, commissionKop, at })),
      })),
    };
  }

  const adminRouter = express.Router();
  adminRouter.use(requireAuth, (req, res, next) => {
    if (!isAdmin(req.user, admins)) return res.status(403).json({ error: "Недостатньо прав" });
    res.set("Cache-Control", "no-store");
    next();
  });

  // Після кожної дії віддаємо весь список: сторінка не вгадує, що змінилося.
  async function snapshot() {
    const links = await prisma.referralLink.findMany({ orderBy: { createdAt: "desc" }, include: { user: { select: { email: true } }, payouts: { orderBy: { createdAt: "desc" } } } });
    const people = await R.listPeople(prisma, links.map((l) => l.id));
    return { links: links.map((l) => ({
      percent: l.percent,
      balance: R.balance(people.filter((p) => p.referralLinkId === l.id), l.payouts),
      payouts: l.payouts.map(payoutView),
      id: l.id, name: l.name, email: l.email, url: urlOf(l), isActive: l.isActive, visits: l.visits, createdAt: l.createdAt,
      openedBy: l.user?.email || null,
      totals: R.totals(people.filter((p) => p.referralLinkId === l.id)),
      people: people.filter((p) => p.referralLinkId === l.id).map((p) => ({ id: p.id, name: p.name, email: p.email, verified: Boolean(p.emailVerifiedAt), at: p.createdAt, purchases: p.purchases })),
    })) };
  }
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

  // Записуємо вже зроблений переказ. Рядок посилання блокуємо, щоб подвійне натискання не записало виплату двічі понад борг.
  adminRouter.post("/:id/payouts", async (req, res) => {
    const data = parse(payoutSchema, req, res);
    if (!data) return;
    const linkId = req.params.id, amountKop = Math.round(data.amountUah * 100);
    const error = await prisma.$transaction(async (tx) => {
      const link = await tx.referralLink.findUnique({ where: { id: linkId } });
      if (!link) return [404, "Посилання не знайдено"];
      const b = await lockedBalance(tx, linkId);
      if (amountKop > b.earnedKop - b.paidKop) return [400, `Партнеру нараховано менше: разом із сумами, що очікують 14 днів, лишилося ${(Math.max(0, b.earnedKop - b.paidKop) / 100).toFixed(2).replace(".", ",")} ₴`];
      const payout = await tx.referralPayout.create({ data: { linkId, amountKop } });
      await tx.auditLog.create({ data: { userId: link.userId, action: "referral.payout", metadata: { payoutId: payout.id, linkId, amountKop, by: req.user.email } } });
      return null;
    });
    if (error) return res.status(error[0]).json({ error: error[1] });
    res.status(201).json(await snapshot());
  });

  // Помилковий запис про гроші можна прибрати; слід лишається в журналі. Узятий доступ уже відкрито, тож його тут не скасувати.
  adminRouter.delete("/:id/payouts/:payoutId", async (req, res) => {
    const { count } = await prisma.referralPayout.deleteMany({ where: { id: req.params.payoutId, linkId: req.params.id, planKind: null } });
    if (!count) return res.status(404).json({ error: "Виплату не знайдено. Оновіть сторінку." });
    await prisma.auditLog.create({ data: { action: "referral.payout_removed", metadata: { payoutId: req.params.payoutId, linkId: req.params.id, by: req.user.email } } });
    res.json(await snapshot());
  });

  return { router, adminRouter, openLink, keepLink };
}

module.exports = { createReferralsRouter };
