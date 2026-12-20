const express = require("express");
const { createRequireAuth } = require("../middleware/requireAuth");
const { quizSchema, MAX_QUIZZES_PER_USER, MAX_IMAGE_BYTES, IMAGE_TYPES } = require("../lib/quiz");

const summary = (q) => ({
  id: q.id, title: q.title, theme: q.theme, caption: q.caption, answerSeconds: q.answerSeconds,
  count: Array.isArray(q.questions) ? q.questions.length : 0, updatedAt: q.updatedAt,
});
const full = (q) => ({ ...summary(q), questions: q.questions });

function createQuizzesRouter({ prisma, jwtSecret }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  router.use(requireAuth);

  async function parse(req, res) {
    const parsed = quizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Перевірте вікторину: назва, від 1 до 20 запитань, у кожному 4 варіанти відповіді." });
      return null;
    }
    return parsed.data;
  }

  // Картинки, які не згадані в запитаннях, видаляємо, щоб не копити сміття.
  async function cleanImages(quizId, questions) {
    const used = questions.map((q) => q.imageId).filter(Boolean);
    await prisma.quizImage.deleteMany({ where: { quizId, id: { notIn: used } } });
  }
  async function checkImages(quizId, questions) {
    const ids = [...new Set(questions.map((q) => q.imageId).filter(Boolean))];
    if (!ids.length) return true;
    const found = await prisma.quizImage.findMany({ where: { quizId, id: { in: ids } }, select: { id: true } });
    return found.length === ids.length;
  }

  router.get("/", async (req, res) => {
    const list = await prisma.quiz.findMany({ where: { userId: req.user.id }, orderBy: { updatedAt: "desc" }, take: MAX_QUIZZES_PER_USER });
    res.json({ quizzes: list.map(summary) });
  });

  router.post("/", async (req, res) => {
    const data = await parse(req, res); if (!data) return;
    if (data.questions.some((q) => q.imageId)) return res.status(400).json({ error: "Спочатку збережіть вікторину, потім додавайте картинки." });
    const count = await prisma.quiz.count({ where: { userId: req.user.id } });
    if (count >= MAX_QUIZZES_PER_USER) return res.status(400).json({ error: `Можна мати до ${MAX_QUIZZES_PER_USER} вікторин. Видаліть непотрібні.` });
    const quiz = await prisma.quiz.create({ data: { ...data, userId: req.user.id } });
    res.status(201).json({ quiz: full(quiz) });
  });

  router.get("/images/:imageId", async (req, res) => {
    const img = await prisma.quizImage.findUnique({ where: { id: req.params.imageId }, include: { quiz: { select: { userId: true } } } });
    if (!img || img.quiz.userId !== req.user.id) return res.status(404).json({ error: "Не знайдено" });
    res.set({ "Content-Type": img.mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
    res.send(Buffer.from(img.data));
  });

  router.get("/:id", async (req, res) => {
    const quiz = await prisma.quiz.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!quiz) return res.status(404).json({ error: "Вікторину не знайдено" });
    res.json({ quiz: full(quiz) });
  });

  router.put("/:id", async (req, res) => {
    const quiz = await prisma.quiz.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!quiz) return res.status(404).json({ error: "Вікторину не знайдено" });
    const data = await parse(req, res); if (!data) return;
    if (!(await checkImages(quiz.id, data.questions))) return res.status(400).json({ error: "Картинку не знайдено, завантажте її ще раз." });
    const updated = await prisma.quiz.update({ where: { id: quiz.id }, data });
    await cleanImages(quiz.id, data.questions);
    res.json({ quiz: full(updated) });
  });

  router.delete("/:id", async (req, res) => {
    const quiz = await prisma.quiz.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!quiz) return res.status(404).json({ error: "Вікторину не знайдено" });
    await prisma.quiz.delete({ where: { id: quiz.id } });
    res.json({ ok: true });
  });

  // Тіло запиту: сам файл (image/jpeg, image/png або image/webp), до 300 КБ. Браузер стискає його перед відправкою.
  router.post("/:id/images", express.raw({ type: IMAGE_TYPES, limit: MAX_IMAGE_BYTES }), async (req, res) => {
    const quiz = await prisma.quiz.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!quiz) return res.status(404).json({ error: "Вікторину не знайдено" });
    const mime = String(req.headers["content-type"] || "").split(";")[0];
    if (!IMAGE_TYPES.includes(mime) || !Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: "Підтримуються лише JPEG, PNG або WebP до 300 КБ." });
    }
    const total = await prisma.quizImage.count({ where: { quizId: quiz.id } });
    if (total >= 40) return res.status(400).json({ error: "Забагато картинок у вікторині." });
    const img = await prisma.quizImage.create({ data: { quizId: quiz.id, mime, data: req.body } });
    res.status(201).json({ imageId: img.id });
  });

  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Файл завеликий (до 300 КБ)." });
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Некоректний JSON" });
    next(err);
  });

  return router;
}

module.exports = { createQuizzesRouter };
