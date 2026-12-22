const express = require("express");
const { createRequireAuth } = require("../middleware/requireAuth");
const D = require("../lib/dj");
const F = require("../lib/djForm");

// /mine/forms — діджей, /a/:code — замовник за посиланням, без акаунта.
function createDjFormsRouter({ prisma, jwtSecret, admins = [], music, notifier }) {
  const router = express.Router();
  const bad = (res, parsed) => res.status(400).json({ error: parsed.error.issues[0]?.message || "Перевірте поля" });
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  const view = (f) => ({ type: f.type, names: f.names, date: f.date, ...f.data, groups: F.groups(f), exits: F.EXITS });

  // ---- Діджей ----
  const own = D.ownPage({ prisma, requireAuth: createRequireAuth({ prisma, jwtSecret }), admins });
  const mine = [...own, async (req, res, next) => {
    req.form = await prisma.djForm.findFirst({ where: { id: String(req.params.id), pageId: req.page.id } });
    return req.form ? next() : res.status(404).json({ error: "Цю анкету вже видалено." });
  }];
  const full = (f) => ({ ...view(f), id: f.id, code: f.code, version: f.version, changes: f.changes.map(({ k, t }) => ({ k, t })) });
  const rows = async (pageId) => (await prisma.djForm.findMany({ where: { pageId }, orderBy: { date: "asc" }, take: F.MAX.forms }))
    .map((f) => ({ id: f.id, code: f.code, type: f.type, names: f.names, date: f.date, place: f.data.place, changes: f.changes.length }));

  router.get("/mine/forms", own, async (req, res) => res.json({ forms: await rows(req.page.id), telegram: Boolean(req.user.telegramChatId) }));
  router.post("/mine/forms", own, async (req, res) => {
    const parsed = F.createSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    if ((await prisma.djForm.count({ where: { pageId: req.page.id } })) >= F.MAX.forms) return res.status(429).json({ error: `Можна мати до ${F.MAX.forms} анкет. Видаліть старі.` });
    const f = await prisma.djForm.create({ data: { pageId: req.page.id, code: F.newCode(), ...parsed.data, data: F.emptyData(), changes: [] } });
    res.status(201).json({ form: full(f) });
  });
  router.get("/mine/forms/:id", mine, (req, res) => res.json({ form: full(req.form) }));
  // Прибираємо лише ті зміни, які діджей справді бачив: замовник міг щойно щось дописати.
  router.post("/mine/forms/:id/seen", mine, async (req, res) => {
    const seen = Number(req.body?.version) || 0;
    for (let i = 0; i < 5; i++) {
      const f = await prisma.djForm.findFirst({ where: { id: req.form.id } });
      if (!f) break;
      const changes = f.changes.filter((c) => c.v > seen), data = { changes, version: f.version + 1, notifyAt: changes.some((c) => !c.sent) ? f.notifyAt : null };
      if ((await prisma.djForm.updateMany({ where: { id: f.id, version: f.version }, data })).count) return res.json({ form: full({ ...f, ...data }) });
    }
    res.status(409).json({ error: "Анкету саме змінюють. Спробуйте ще раз." });
  });
  router.delete("/mine/forms/:id", mine, async (req, res) => {
    await prisma.djForm.deleteMany({ where: { id: req.form.id } });
    res.json({ forms: await rows(req.page.id) });
  });

  // ---- Замовник. Анкета працює й тоді, коли тариф діджея закінчився: відповіді не мають губитися. ----
  const find = async (code) => {
    if (!/^[a-z0-9]{16}$/.test(String(code))) return null;
    const f = await prisma.djForm.findUnique({ where: { code: String(code) }, include: { page: { include: { user: { select: { status: true } } } } } });
    return f && f.page.user?.status === "ACTIVE" ? f : null;
  };
  const gone = (res) => res.status(404).json({ error: "Ця анкета більше не працює. Напишіть своєму діджею.", code: "gone" });
  const forGuest = (f) => ({ dj: f.page.name, form: view(f) });

  router.get("/a/:code", D.perPage(300), async (req, res) => { const f = await find(req.params.code); return f ? res.json(forGuest(f)) : gone(res); });
  router.get("/a/:code/search", D.perPage(120), async (req, res) => {
    if (!(await find(req.params.code))) return gone(res);
    const found = await music.search(String(req.query.q || "").slice(0, 80));
    res.json({ off: found === null, tracks: found || [] });
  });
  router.post("/a/:code", D.perPage(120), async (req, res) => {
    const parsed = F.opSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    for (let i = 0; i < 6; i++) {
      const f = await find(req.params.code);
      if (!f) return gone(res);
      let r;
      try { r = F.apply(f, parsed.data, { music }); } catch (e) { if (!e.user) throw e; return res.status(400).json({ error: e.message, code: e.code }); }
      if (r.touched) {
        const { count } = await prisma.djForm.updateMany({ where: { id: f.id, version: f.version }, data: r.data });
        if (!count) continue; // наречена й наречений зберегли одночасно — повторюємо на свіжих даних
        if (r.data.notifyAt) notifier.arm(r.data.notifyAt);
      }
      return res.json({ ...forGuest({ ...f, ...(r.touched && r.data) }), added: r.added });
    }
    res.status(409).json({ error: "Не вдалося зберегти. Спробуйте ще раз." });
  });

  return router;
}

module.exports = { createDjFormsRouter };
