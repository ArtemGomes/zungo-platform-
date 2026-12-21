const express = require("express");
const { createRequireAuth } = require("../middleware/requireAuth");
const { ceremonySchema, MAX_PER_USER } = require("../lib/ceremony");

const summary = (c) => ({ id: c.id, title: c.title, theme: c.theme, style: c.style || {}, count: Array.isArray(c.nominations) ? c.nominations.length : 0, updatedAt: c.updatedAt });
const full = (c) => ({ ...summary(c), nominations: c.nominations });

function createCeremoniesRouter({ prisma, jwtSecret }) {
  const router = express.Router();
  router.use(createRequireAuth({ prisma, jwtSecret }));

  function parse(req, res) {
    const parsed = ceremonySchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Перевірте церемонію: назва, від 1 до 12 номінацій, у кожній від 1 до 8 номінантів (імена та фото до ~65 КБ)." }); return null; }
    return parsed.data;
  }
  const own = (req) => prisma.ceremony.findFirst({ where: { id: req.params.id, userId: req.user.id } });

  router.get("/", async (req, res) => {
    const list = await prisma.ceremony.findMany({ where: { userId: req.user.id }, orderBy: { updatedAt: "desc" }, take: MAX_PER_USER });
    res.json({ ceremonies: list.map(summary) });
  });
  router.post("/", async (req, res) => {
    const data = parse(req, res); if (!data) return;
    if ((await prisma.ceremony.count({ where: { userId: req.user.id } })) >= MAX_PER_USER) return res.status(400).json({ error: `Можна мати до ${MAX_PER_USER} церемоній. Видаліть непотрібні.` });
    res.status(201).json({ ceremony: full(await prisma.ceremony.create({ data: { ...data, userId: req.user.id } })) });
  });
  router.get("/:id", async (req, res) => {
    const c = await own(req); if (!c) return res.status(404).json({ error: "Церемонію не знайдено" });
    res.json({ ceremony: full(c) });
  });
  router.put("/:id", async (req, res) => {
    const c = await own(req); if (!c) return res.status(404).json({ error: "Церемонію не знайдено" });
    const data = parse(req, res); if (!data) return;
    res.json({ ceremony: full(await prisma.ceremony.update({ where: { id: c.id }, data })) });
  });
  router.delete("/:id", async (req, res) => {
    const c = await own(req); if (!c) return res.status(404).json({ error: "Церемонію не знайдено" });
    await prisma.ceremony.delete({ where: { id: c.id } });
    res.json({ ok: true });
  });
  return router;
}

module.exports = { createCeremoniesRouter };
