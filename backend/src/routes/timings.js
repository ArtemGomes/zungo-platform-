const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { createRequireAuth } = require("../middleware/requireAuth");
const { hasPaidAccess } = require("../lib/access");
const L = require("../lib/timing");

const MAX_PER_USER = 500;
const NOT_FOUND = { error: "Таймінг не знайдено" };

function createTimingsRouter({ prisma, jwtSecret, admins = [] }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });

  // Зберігаємо лише поверх тієї версії, яку людина бачила; інакше віддаємо свіжу (409).
  async function update(req, res, where, view, prepare = (d) => d) {
    const parsed = L.updateSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Перевірте таймінг" });
    const { version, ...fields } = parsed.data;
    const current = await prisma.timing.findFirst({ where });
    if (!current) return res.status(404).json(NOT_FOUND);
    const data = prepare(fields, current);
    const r = await prisma.timing.updateMany({ where: { ...where, version }, data: { ...data, version: { increment: 1 } } });
    const timing = await prisma.timing.findFirst({ where });
    if (!timing) return res.status(404).json(NOT_FOUND); // щойно видалили
    if (r.count === 0) return res.status(409).json({ error: "Таймінг щойно змінила інша людина.", timing: view(timing) });
    res.json({ version: timing.version });
  }

  // ---- За посиланням, без акаунта ----
  const shared = express.Router();
  shared.use(rateLimit({ windowMs: 5 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => req.path, message: { error: "Забагато запитів. Спробуйте за кілька хвилин." } }));
  shared.get("/:token", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.params.token === L.SAMPLE_TOKEN) return res.json({ role: "sample", timing: L.sampleTiming(), host: { name: "" } });
    const found = await L.findShared(prisma, req.params.token, admins);
    if (!found) return res.status(404).json(NOT_FOUND);
    if (found.frozen) return res.status(403).json({ error: "Таймінг тимчасово недоступний. Зв’яжіться з ведучим.", code: "frozen" });
    res.json({ role: found.role, timing: L.forRole(found.timing, found.role), host: L.hostInfo(found.timing.user) });
  });
  shared.put("/:token", async (req, res) => {
    const found = await L.findShared(prisma, req.params.token, admins);
    if (!found) return res.status(404).json(NOT_FOUND);
    if (found.frozen) return res.status(403).json({ error: "Таймінг тимчасово недоступний. Зв’яжіться з ведучим.", code: "frozen" });
    if (found.role !== "edit") return res.status(403).json({ error: "За цим посиланням таймінг можна лише переглядати." });
    return update(req, res, { id: found.timing.id, editToken: req.params.token }, (t) => L.forRole(t, "edit"), L.keepPrivate);
  });
  router.use("/shared", shared);

  // ---- Власник: підтверджена пошта й оплачений доступ, як і для сторінки замовника ----
  router.use(requireAuth, async (req, res, next) => {
    if (!req.user.emailVerifiedAt) return res.status(403).json({ error: "Спершу підтвердьте пошту — лист уже у вашій скриньці.", code: "unverified" });
    if (!(await hasPaidAccess(prisma, req.user, admins))) return res.status(403).json({ error: "Таймінги доступні з будь-яким тарифом.", code: "payment" });
    next();
  });
  const mine = (req) => ({ id: String(req.params.id), userId: req.user.id });

  router.get("/", async (req, res) => {
    const list = await prisma.timing.findMany({ where: { userId: req.user.id }, orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: { id: true, title: true, date: true, endDate: true, format: true, formatName: true, city: true, venue: true } });
    res.json({ timings: list.map(L.summary) });
  });
  router.post("/", async (req, res) => {
    const parsed = L.createSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Перевірте поля" });
    if ((await prisma.timing.count({ where: { userId: req.user.id } })) >= MAX_PER_USER) return res.status(400).json({ error: "Забагато таймінгів. Видаліть старі." });
    const { base, start, ...data } = parsed.data;
    const count = L.dayCount(data);
    let days = null;
    if (base === "template") days = L.templateDays(data.format, count, start);
    else {
      const source = await prisma.timing.findFirst({ where: { id: base, userId: req.user.id } });
      if (!source) return res.status(404).json({ error: "Таймінг, з якого робимо копію, не знайдено." });
      days = L.copyDays(source.days, count, start);
    }
    const timing = await prisma.timing.create({ data: { ...data, userId: req.user.id, days, ...L.newTokens() } });
    res.status(201).json({ timing: L.forOwner(timing) });
  });
  router.get("/:id", async (req, res) => {
    const timing = await prisma.timing.findFirst({ where: mine(req) });
    return timing ? res.json({ timing: L.forOwner(timing) }) : res.status(404).json(NOT_FOUND);
  });
  router.put("/:id", (req, res) => update(req, res, mine(req), L.forOwner));
  router.delete("/:id", async (req, res) => {
    const r = await prisma.timing.deleteMany({ where: mine(req) });
    return r.count ? res.json({ ok: true }) : res.status(404).json(NOT_FOUND);
  });
  // Нове посилання: старе одразу перестає працювати (наприклад, якщо потрапило не до тих людей).
  router.post("/:id/links/:role", async (req, res) => {
    const field = Object.hasOwn(L.ROLES, req.params.role) ? L.ROLES[req.params.role] : null;
    const token = L.newToken();
    const r = field ? await prisma.timing.updateMany({ where: mine(req), data: { [field]: token } }) : { count: 0 };
    return r.count ? res.json({ token }) : res.status(404).json(NOT_FOUND);
  });
  return router;
}
module.exports = { createTimingsRouter };
