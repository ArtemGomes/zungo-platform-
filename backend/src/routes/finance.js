// Вкладка «Фінанси» в адмінці. Доступна лише адміністратору.
const express = require("express");
const { z } = require("zod");
const { createRequireAuth } = require("../middleware/requireAuth");
const { isAdmin } = require("../lib/access");
const { CATEGORIES, collectFinance, listRates } = require("../lib/finance");

const day = z.string({ error: "Вкажіть дату" }).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}, "Вкажіть правильну дату").transform((v) => new Date(`${v}T00:00:00Z`));
const percent = z.number({ error: "Вкажіть відсоток від 0 до 100" }).min(0, "Вкажіть відсоток від 0 до 100").max(100, "Вкажіть відсоток від 0 до 100").transform((v) => Math.round(v * 100));

const entrySchema = z.object({
  kind: z.enum(["INCOME", "EXPENSE"], { error: "Оберіть: дохід чи витрата" }),
  category: z.string({ error: "Оберіть категорію" }),
  title: z.string({ error: "Напишіть, за що ці гроші" }).trim().min(2, "Напишіть, за що ці гроші").max(120, "Опис занадто довгий"),
  amountUah: z.number({ error: "Вкажіть суму" }).min(0.01, "Вкажіть суму").max(1_000_000, "Сума завелика"),
  taxed: z.boolean().default(false),
  date: day,
}).refine((e) => Object.hasOwn(CATEGORIES[e.kind], e.category), "Оберіть категорію");
const rateSchema = z.object({ servicePercent: percent, taxPercent: percent, from: day });

function createFinanceRouter({ prisma, jwtSecret, admins = [] }) {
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
  // Після кожної дії віддаємо весь перерахований звіт за той самий період.
  const send = async (req, res, status = 200) => {
    const month = /^20\d\d-(0[1-9]|1[0-2])$/.test(req.query.month) ? req.query.month : null;
    res.status(status).json(await collectFinance(prisma, month));
  };
  const log = (req, action, metadata) => prisma.auditLog.create({ data: { userId: req.user.id, action, metadata } });

  router.get("/", (req, res) => send(req, res));

  router.post("/entries", async (req, res) => {
    const data = parse(entrySchema, req, res);
    if (!data) return;
    const { amountUah, ...rest } = data;
    await prisma.financeEntry.create({ data: { ...rest, taxed: data.kind === "INCOME" && data.taxed, amountKop: Math.round(amountUah * 100) } });
    await send(req, res, 201);
  });

  router.delete("/entries/:id", async (req, res) => {
    const entry = await prisma.financeEntry.findUnique({ where: { id: req.params.id } });
    const { count } = await prisma.financeEntry.deleteMany({ where: { id: req.params.id } });
    if (!count) return res.status(404).json({ error: "Запис не знайдено. Оновіть сторінку." });
    await log(req, "finance.entry_removed", { kind: entry.kind, title: entry.title, amountKop: entry.amountKop, date: entry.date });
    await send(req, res);
  });

  // Нова ставка діє з указаної дати. Та сама дата ще раз: виправляємо запис.
  router.post("/rates", async (req, res) => {
    const data = parse(rateSchema, req, res);
    if (!data) return;
    const values = { serviceBps: data.servicePercent, taxBps: data.taxPercent };
    await prisma.financeRate.upsert({ where: { fromDate: data.from }, update: values, create: { fromDate: data.from, ...values } });
    await log(req, "finance.rate_set", { ...values, from: data.from });
    await send(req, res, 201);
  });

  router.delete("/rates/:id", async (req, res) => {
    const rates = await listRates(prisma);
    if (!rates.some((r) => r.id === req.params.id)) return res.status(404).json({ error: "Запис не знайдено. Оновіть сторінку." });
    if (rates.length === 1) return res.status(400).json({ error: "Це єдиний запис. Змініть відсотки, а не прибирайте їх." });
    await prisma.financeRate.deleteMany({ where: { id: req.params.id } });
    await log(req, "finance.rate_removed", { id: req.params.id });
    await send(req, res);
  });

  return router;
}

module.exports = { createFinanceRouter };
