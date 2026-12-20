const express = require("express");
const { createRequireAuth } = require("../middleware/requireAuth");
const { quizSchema, MAX_QUIZZES_PER_USER, MAX_IMAGE_BYTES, IMAGE_TYPES } = require("../lib/quiz");

const summary = (q) => ({
  id: q.id, title: q.title, theme: q.theme, caption: q.caption, answerSeconds: q.answerSeconds, style: q.style || {}, isPublic: Boolean(q.isPublic),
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
      res.status(400).json({ error: "Перевірте вікторину: назва, від 1 до 20 запитань, у кожному від 2 до 4 варіантів відповіді." });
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

  // Публікація в бібліотеку: лише з підтвердженою поштою. Повертає поля для запису або null з відповіддю про помилку.
  function publishFields(req, res, isPublic, wasPublic) {
    if (isPublic === undefined) return {};
    if (isPublic && !wasPublic) {
      if (!req.user.emailVerifiedAt) { res.status(400).json({ error: "Щоб опублікувати вікторину в бібліотеці, підтвердьте пошту." }); return null; }
      return { isPublic: true, publishedAt: new Date() };
    }
    if (!isPublic) return { isPublic: false, publishedAt: null };
    return {};
  }

  // Бібліотека: публічні вікторини всіх користувачів (без відповідей, лише запитання для огляду).
  router.get("/library", async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 60);
    const where = { isPublic: true, ...(q ? { title: { contains: q, mode: "insensitive" } } : {}) };
    const list = await prisma.quiz.findMany({ where, include: { user: { select: { name: true } } }, orderBy: { publishedAt: "desc" }, take: 60 });
    res.json({ quizzes: list.map((x) => ({
      id: x.id, title: x.title, caption: x.caption, theme: x.theme, style: x.style || {}, answerSeconds: x.answerSeconds,
      count: Array.isArray(x.questions) ? x.questions.length : 0, mine: x.userId === req.user.id,
      author: x.user?.name || "Автор", publishedAt: x.publishedAt,
      sample: (Array.isArray(x.questions) ? x.questions : []).slice(0, 3).map((k) => k.text),
    })) });
  });

  // Копія публічної вікторини у свій акаунт (приватна, разом із картинками).
  router.post("/library/:id/copy", async (req, res) => {
    const src = await prisma.quiz.findFirst({ where: { id: req.params.id, isPublic: true } });
    if (!src) return res.status(404).json({ error: "Вікторину не знайдено" });
    const count = await prisma.quiz.count({ where: { userId: req.user.id } });
    if (count >= MAX_QUIZZES_PER_USER) return res.status(400).json({ error: `Можна мати до ${MAX_QUIZZES_PER_USER} вікторин. Видаліть непотрібні.` });
    const questions = src.questions.map((k) => ({ ...k, imageId: null }));
    const copy = await prisma.quiz.create({ data: { userId: req.user.id, title: `${src.title} (копія)`.slice(0, 60), caption: src.caption, theme: src.theme, style: src.style || {}, answerSeconds: src.answerSeconds, questions } });
    let changed = false;
    for (let i = 0; i < src.questions.length; i++) {
      const imageId = src.questions[i].imageId;
      if (!imageId) continue;
      const img = await prisma.quizImage.findUnique({ where: { id: imageId } });
      if (!img || img.quizId !== src.id) continue;
      const copied = await prisma.quizImage.create({ data: { quizId: copy.id, mime: img.mime, data: img.data } });
      questions[i].imageId = copied.id; changed = true;
    }
    const final = changed ? await prisma.quiz.update({ where: { id: copy.id }, data: { questions } }) : copy;
    res.status(201).json({ quiz: full(final) });
  });

  router.get("/", async (req, res) => {
    const list = await prisma.quiz.findMany({ where: { userId: req.user.id }, orderBy: { updatedAt: "desc" }, take: MAX_QUIZZES_PER_USER });
    res.json({ quizzes: list.map(summary) });
  });

  router.post("/", async (req, res) => {
    const data = await parse(req, res); if (!data) return;
    if (data.questions.some((q) => q.imageId)) return res.status(400).json({ error: "Спочатку збережіть вікторину, потім додавайте картинки." });
    const count = await prisma.quiz.count({ where: { userId: req.user.id } });
    if (count >= MAX_QUIZZES_PER_USER) return res.status(400).json({ error: `Можна мати до ${MAX_QUIZZES_PER_USER} вікторин. Видаліть непотрібні.` });
    const { isPublic, ...rest } = data;
    const extra = publishFields(req, res, isPublic, false); if (extra === null) return;
    const quiz = await prisma.quiz.create({ data: { ...rest, ...extra, userId: req.user.id } });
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
    const { isPublic, ...rest } = data;
    const extra = publishFields(req, res, isPublic, quiz.isPublic); if (extra === null) return;
    const updated = await prisma.quiz.update({ where: { id: quiz.id }, data: { ...rest, ...extra } });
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
