// Керування промокодами в адмінці. Активація: POST /api/auth/promo і форма реєстрації (routes/auth.js).
const express = require("express");
const { z } = require("zod");
const { createRequireAuth } = require("../middleware/requireAuth");
const { PLANS, isAdmin } = require("../lib/access");
const { normalizeCode, randomCode, endOfKyivDay, kyivDay } = require("../lib/promos");

const LIMIT_ERROR = "Кількість людей: ціле число від 1";
const DAY_ERROR = "Вкажіть правильну дату закінчення";
const maxUses = z.number({ error: LIMIT_ERROR }).int(LIMIT_ERROR).min(1, LIMIT_ERROR).max(1_000_000, LIMIT_ERROR).nullable();
// Останній день дії за Києвом, включно.
const lastDay = z.string({ error: DAY_ERROR }).regex(/^\d{4}-\d{2}-\d{2}$/, DAY_ERROR).refine(endOfKyivDay, DAY_ERROR).nullable();
const note = z.string().trim().max(120, "Нотатка занадто довга").transform((v) => v || null);

const common = {
  code: z.string().trim().max(60, "Код занадто довгий").default(""),
  note: note.default(null), maxUses: maxUses.default(null), lastDay: lastDay.default(null),
};
const PERCENT_ERROR = "Знижка: ціле число від 1 до 99";
const createSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ACCESS"), planKind: z.enum(Object.keys(PLANS), { error: "Оберіть тариф" }), ...common }),
  z.object({ kind: z.literal("DISCOUNT"), percent: z.number({ error: PERCENT_ERROR }).int(PERCENT_ERROR).min(1, PERCENT_ERROR).max(99, PERCENT_ERROR), ...common }),
], { error: "Оберіть, що дає промокод" });
const updateSchema = z.object({ note: note.optional(), maxUses: maxUses.optional(), lastDay: lastDay.optional(), isActive: z.boolean().optional() });

function createPromosAdminRouter({ prisma, jwtSecret, admins = [] }) {
  const router = express.Router();
  router.use(createRequireAuth({ prisma, jwtSecret }), (req, res, next) => {
    if (!isAdmin(req.user, admins)) return res.status(403).json({ error: "Недостатньо прав" });
    res.set("Cache-Control", "no-store");
    next();
  });

  const parse = (schema, req, res) => {
    const r = schema.safeParse(req.body ?? {});
    if (!r.success) res.status(400).json({ error: r.error.issues[0].message });
    return r.success ? r.data : null;
  };

  // Після кожної дії віддаємо весь список: сторінка не вгадує, що змінилося.
  async function snapshot(now = new Date()) {
    const rows = await prisma.promoCode.findMany({
      orderBy: { createdAt: "desc" },
      include: { redemptions: { orderBy: { createdAt: "desc" }, include: { user: { select: { email: true, name: true } } } } },
    });
    return { promos: rows.map((p) => ({
      id: p.id, code: p.code, kind: p.kind, planKind: p.planKind, percent: p.percent, note: p.note, maxUses: p.maxUses, isActive: p.isActive,
      lastDay: p.expiresAt && kyivDay(p.expiresAt), expired: Boolean(p.expiresAt && p.expiresAt <= now), createdAt: p.createdAt,
      people: p.redemptions.map((r) => ({ id: r.id, email: r.user.email, name: r.user.name, at: r.createdAt, usedAt: r.usedAt })),
    })) };
  }

  router.get("/", async (req, res) => res.json(await snapshot()));

  router.post("/", async (req, res) => {
    const data = parse(createSchema, req, res);
    if (!data) return;
    const { code: typed, lastDay: day, ...fields } = data;
    const code = typed ? normalizeCode(typed) : randomCode();
    if (!code) return res.status(400).json({ error: "Код: від 3 до 30 латинських літер, цифр або дефісів" });
    const expiresAt = day && endOfKyivDay(day);
    if (expiresAt && expiresAt <= new Date()) return res.status(400).json({ error: "Дата закінчення вже минула" });
    try {
      const promo = await prisma.promoCode.create({ data: { ...fields, code, expiresAt } });
      await prisma.auditLog.create({ data: { userId: req.user.id, action: "admin.promo_created", metadata: { promoId: promo.id, code } } });
    } catch (e) {
      if (e.code === "P2002") return res.status(409).json({ error: `Промокод ${code} уже є. Придумайте інший.` });
      throw e;
    }
    res.status(201).json({ ...(await snapshot()), created: code });
  });

  // Що саме дає код, змінити не можна: його вже могли роздати. Для іншої знижки створюють новий.
  router.patch("/:id", async (req, res) => {
    const data = parse(updateSchema, req, res);
    if (!data) return;
    const { lastDay: day, ...fields } = data;
    if (day !== undefined) fields.expiresAt = day && endOfKyivDay(day);
    const { count } = await prisma.promoCode.updateMany({ where: { id: req.params.id }, data: fields });
    if (!count) return res.status(404).json({ error: "Промокод не знайдено" });
    await prisma.auditLog.create({ data: { userId: req.user.id, action: "admin.promo_updated", metadata: { promoId: req.params.id, ...data } } });
    res.json(await snapshot());
  });

  return router;
}

module.exports = { createPromosAdminRouter };
