// Фото-приклади ведучого для «Повтори фото»: додати, переставити, прибрати.
const crypto = require("crypto");
const express = require("express");
const { createRequireAuth } = require("../middleware/requireAuth");
const { MAX_EXAMPLES, MAX_BYTES, listExamples, getExample, forget } = require("../lib/momentExamples");

function createMomentExamplesRouter({ prisma, jwtSecret }) {
  const router = express.Router();
  router.use(createRequireAuth({ prisma, jwtSecret }));
  const list = async (req, res, status = 200) => res.status(status).json({ examples: await listExamples(prisma, req.user.id), max: MAX_EXAMPLES });

  router.get("/", (req, res) => list(req, res));

  router.get("/:id", async (req, res) => {
    const mine = await prisma.momentExample.findFirst({ where: { id: req.params.id, userId: req.user.id }, select: { id: true } });
    const buf = mine && await getExample(prisma, mine.id);
    if (!buf) return res.status(404).json({ error: "Фото не знайдено" });
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(buf);
  });

  // Тіло запиту: сам JPEG. Браузер стискає фото перед відправкою.
  router.post("/", express.raw({ type: "image/jpeg", limit: MAX_BYTES }), async (req, res) => {
    if (!req.user.emailVerifiedAt) return res.status(403).json({ error: "Щоб додавати фото, підтвердьте пошту в кабінеті." });
    const b = req.body;
    if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return res.status(400).json({ error: "Не вдалося прочитати фото. Спробуйте інший файл." });
    const have = await prisma.momentExample.aggregate({ where: { userId: req.user.id }, _count: true, _max: { pos: true } });
    if (have._count >= MAX_EXAMPLES) return res.status(400).json({ error: `Можна мати до ${MAX_EXAMPLES} фото. Приберіть непотрібні.` });
    await prisma.momentExample.create({ data: { id: crypto.randomBytes(12).toString("hex"), userId: req.user.id, pos: (have._max.pos ?? -1) + 1, data: b } });
    return list(req, res, 201);
  });

  router.put("/order", express.json({ limit: "10kb" }), async (req, res) => {
    const have = await listExamples(prisma, req.user.id);
    const want = Array.isArray(req.body?.ids) ? req.body.ids.filter((id, i, a) => have.includes(id) && a.indexOf(id) === i) : [];
    const ids = want.concat(have.filter((id) => !want.includes(id))); // чого немає в запиті (додали з іншої вкладки), лишається в кінці
    await prisma.$transaction(ids.map((id, pos) => prisma.momentExample.update({ where: { id }, data: { pos } })));
    return list(req, res);
  });

  router.delete("/:id", async (req, res) => {
    const { count } = await prisma.momentExample.deleteMany({ where: { id: req.params.id, userId: req.user.id } });
    if (count) forget(req.params.id);
    return list(req, res);
  });

  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Фото завелике. Спробуйте інший файл." });
    next(err);
  });
  return router;
}

module.exports = { createMomentExamplesRouter };
