const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { createRequireAuth } = require("../middleware/requireAuth");
const { hasPaidAccess } = require("../lib/access");
const G = require("../lib/eventGuests");
const game = require("../games/who-among-us/game");

const GONE = { error: "Цей QR-код не працює. Попросіть ведучого показати новий." };
const CLOSED = { error: "Анкету для цього свята закрито. Зверніться до ведучого.", code: "closed" };

// Анкети гостей і набори запитань для гри «Хто серед нас».
function createEventGuestsRouter({ prisma, jwtSecret, admins = [], gameHub }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const limit = (n) => rateLimit({ windowMs: 5 * 60 * 1000, limit: n, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => `${req.method}${req.params.token}`, message: { error: "Забагато запитів. Спробуйте за хвилину." } });

  // ---- Гість, без акаунта. Увесь зал зазвичай в одній мережі Wi-Fi, тож ліміт рахуємо на свято, а не на IP. ----
  async function event(req, res, next) {
    res.set("Cache-Control", "no-store");
    const t = await G.findEvent(prisma, req.params.token, admins);
    if (!t) return res.status(404).json(GONE);
    if (t.closed) return res.status(403).json(CLOSED);
    req.event = t;
    next();
  }
  const me = (req) => {
    const secret = req.get("x-guest-secret");
    return secret ? prisma.eventGuest.findFirst({ where: { timingId: req.event.id, secretHash: G.hashSecret(secret) }, select: G.FIELDS }) : null;
  };
  const roomOf = (id) => { const h = gameHub.get(game.id); return h ? h.findRoom((r) => r.eventId === id) : null; };

  router.get("/join/:token", limit(20000), event, async (req, res) => {
    const g = await me(req);
    res.json({ event: { title: req.event.title, format: req.event.format }, me: g ? G.view(g) : null, room: roomOf(req.event.id) });
  });
  router.post("/join/:token", limit(1500), event, async (req, res) => {
    const parsed = G.profileSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: "Впишіть ім’я (до 24 символів) і факт про себе (до 140)." });
    const { photo, ...data } = parsed.data;
    const buf = photo === undefined ? null : G.decodePhoto(photo);
    if (photo !== undefined && !buf) return res.status(400).json({ error: "Не вдалося прочитати фото. Зробіть інше." });
    const current = await me(req);
    if (current) {
      // Гість змінив факт після того, як ведучий прибрав анкету, — рішення ведучого лишається.
      const g = await prisma.eventGuest.update({ where: { id: current.id }, data: { ...data, ...(buf ? { photo: buf, photoRev: { increment: 1 } } : {}) }, select: G.FIELDS });
      game.syncGuest(req.event.id, g);
      return res.json({ me: G.view(g) });
    }
    if (!buf) return res.status(400).json({ error: "Зробіть селфі, без нього гра не впізнає вас." });
    if ((await prisma.eventGuest.count({ where: { timingId: req.event.id } })) >= G.MAX_GUESTS) return res.status(400).json({ error: "Усі місця в цій грі вже зайняті." });
    const secret = G.newSecret();
    const g = await prisma.eventGuest.create({ data: { ...data, photo: buf, timingId: req.event.id, secretHash: G.hashSecret(secret) }, select: G.FIELDS });
    game.syncGuest(req.event.id, g);
    res.status(201).json({ me: G.view(g), secret });
  });
  router.delete("/join/:token", limit(1500), event, async (req, res) => {
    const g = await me(req);
    if (g) { await prisma.eventGuest.deleteMany({ where: { id: g.id } }); game.dropGuest(req.event.id, g.id); }
    res.json({ ok: true });
  });

  // Фото: адресу знає лише той, хто бачить гру чи список ведучого (випадковий id).
  router.get("/photo/:key", async (req, res) => {
    const [id, rev] = String(req.params.key).split(".");
    let buf = game.getPhoto(req.params.key);
    if (!buf && /^[a-z0-9]{20,32}$/.test(id)) {
      const g = await prisma.eventGuest.findFirst({ where: { id, photoRev: Number(rev) || 0 }, select: { photo: true } });
      if (g) { buf = Buffer.from(g.photo); game.cachePhoto(req.params.key, buf); }
    }
    if (!buf) return res.status(404).end();
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(buf);
  });

  // Приєднання за 6-значним кодом: якщо кімната належить святу, телефон переходить до анкети цього свята.
  router.get("/room/:code", async (req, res) => {
    const h = gameHub.get(game.id);
    const id = h ? h.eventOf(req.params.code) : null;
    const t = id ? await prisma.timing.findFirst({ where: { id } }) : null;
    res.set("Cache-Control", "no-store").json({ token: t ? t.guestToken : null });
  });

  // ---- Власні набори запитань: досить входу ----
  router.get("/presets", requireAuth, async (req, res) => {
    const list = await prisma.questionPreset.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "asc" } });
    res.json({ presets: list.map((p) => ({ id: p.id, title: p.title, questions: p.questions })) });
  });
  router.post("/presets", requireAuth, async (req, res) => {
    const parsed = G.presetSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: "Впишіть назву набору й від 1 до 40 запитань, кожне до 120 символів." });
    if ((await prisma.questionPreset.count({ where: { userId: req.user.id } })) >= 50) return res.status(400).json({ error: "Забагато наборів. Видаліть зайві." });
    const p = await prisma.questionPreset.create({ data: { ...parsed.data, userId: req.user.id } });
    res.status(201).json({ preset: { id: p.id, title: p.title, questions: p.questions } });
  });
  router.put("/presets/:id", requireAuth, async (req, res) => {
    const parsed = G.presetSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: "Впишіть назву набору й від 1 до 40 запитань, кожне до 120 символів." });
    const r = await prisma.questionPreset.updateMany({ where: { id: String(req.params.id), userId: req.user.id }, data: parsed.data });
    return r.count ? res.json({ preset: { id: req.params.id, ...parsed.data } }) : res.status(404).json({ error: "Набір не знайдено" });
  });
  router.delete("/presets/:id", requireAuth, async (req, res) => {
    const r = await prisma.questionPreset.deleteMany({ where: { id: String(req.params.id), userId: req.user.id } });
    return r.count ? res.json({ ok: true }) : res.status(404).json({ error: "Набір не знайдено" });
  });

  // ---- Ведучий: анкети свого свята ----
  const own = [requireAuth, async (req, res, next) => {
    if (!(await hasPaidAccess(prisma, req.user, admins))) return res.status(403).json({ error: "Анкети гостей доступні з будь-яким тарифом.", code: "payment" });
    req.event = await prisma.timing.findFirst({ where: { id: String(req.params.id), userId: req.user.id } });
    return req.event ? next() : res.status(404).json({ error: "Свято не знайдено" });
  }];
  router.get("/event/:id", own, async (req, res) => {
    const token = await G.guestToken(prisma, req.event);
    const list = await prisma.eventGuest.findMany({ where: { timingId: req.event.id }, orderBy: { createdAt: "asc" }, select: G.FIELDS });
    const { id, title, format, formatName, date, endDate, city } = req.event;
    res.json({ event: { id, title, format, formatName, date, endDate, city }, token, guests: list.map((g) => ({ ...G.view(g), hidden: g.hidden })) });
  });
  router.patch("/event/:id/:guest", own, async (req, res) => {
    if (typeof req.body?.hidden !== "boolean") return res.status(400).json({ error: "Некоректний запит" });
    const where = { id: String(req.params.guest), timingId: req.event.id };
    await prisma.eventGuest.updateMany({ where, data: { hidden: req.body.hidden } });
    const g = await prisma.eventGuest.findFirst({ where, select: G.FIELDS });
    if (!g) return res.status(404).json({ error: "Гостя не знайдено" });
    game.syncGuest(req.event.id, g);
    res.json({ ok: true });
  });
  router.delete("/event/:id/:guest", own, async (req, res) => {
    await prisma.eventGuest.deleteMany({ where: { id: String(req.params.guest), timingId: req.event.id } });
    game.dropGuest(req.event.id, String(req.params.guest));
    res.json({ ok: true });
  });
  return router;
}
module.exports = { createEventGuestsRouter };
