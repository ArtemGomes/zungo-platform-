const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { createRequireAuth } = require("../middleware/requireAuth");
const D = require("../lib/dj");
const F = require("../lib/djForm");
const Files = require("../lib/djFiles");
const Sample = require("../lib/djFormSample");
const { networkKey } = require("../lib/guestDemo");

// /mine/forms — діджей, /a/:code — замовник за посиланням, без акаунта.
function createDjFormsRouter({ prisma, jwtSecret, admins = [], music, notifier, files }) {
  const router = express.Router();
  const bad = (res, parsed) => res.status(400).json({ error: parsed.error.issues[0]?.message || "Перевірте поля" });
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  // Назовні йде лише розмір файлу, а не його місце у сховищі.
  const open = (s) => (s?.file ? { ...s, file: { ext: s.file.ext, size: s.file.size } } : s);
  const data = (d) => ({ ...d, want: d.want.map(open), stop: d.stop.map(open), mom: Object.fromEntries(Object.entries(d.mom).map(([k, m]) => [k, m.song ? { ...m, song: open(m.song) } : m])) });
  const view = (f) => ({ type: f.type, names: f.names, date: f.date, ...data(f.data), groups: F.groups(f), exits: F.EXITS });

  // ---- Діджей ----
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const own = D.ownPage({ prisma, requireAuth, admins }), ownOrPult = D.ownOrPult({ prisma, requireAuth, jwtSecret, admins });
  const findMine = async (req, res, next) => {
    req.form = await prisma.djForm.findFirst({ where: { id: String(req.params.id), pageId: req.page.id } });
    return req.form ? next() : res.status(404).json({ error: "Цю анкету вже видалено." });
  };
  const mine = [...own, findMine], mineOrPult = [...ownOrPult, findMine];
  const full = (f) => ({ ...view(f), id: f.id, code: f.code, version: f.version, changes: f.changes.map(({ k, t }) => ({ k, t })) });
  const rows = async (pageId) => (await prisma.djForm.findMany({ where: { pageId }, orderBy: { date: "asc" }, take: F.MAX.forms }))
    .map((f) => ({ id: f.id, code: f.code, type: f.type, names: f.names, date: f.date, place: f.data.place, changes: f.changes.length }));

  router.get("/mine/forms", ownOrPult, async (req, res) => res.json({ forms: await rows(req.page.id), telegram: Boolean(req.user.telegramChatId) }));
  router.post("/mine/forms", ownOrPult, async (req, res) => {
    const parsed = F.createSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    if ((await prisma.djForm.count({ where: { pageId: req.page.id } })) >= F.MAX.forms) return res.status(429).json({ error: `Можна мати до ${F.MAX.forms} анкет. Видаліть старі.` });
    const f = await prisma.djForm.create({ data: { pageId: req.page.id, code: F.newCode(), ...parsed.data, data: F.emptyData(), changes: [] } });
    res.status(201).json({ form: full(f) });
  });
  router.get("/mine/forms/:id", mineOrPult, (req, res) => res.json({ form: full(req.form) }));
  // Прибираємо лише ті зміни, які діджей справді бачив: замовник міг щойно щось дописати.
  router.post("/mine/forms/:id/seen", mineOrPult, async (req, res) => {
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
    files.cleanup(req.form.data);
    res.json({ forms: await rows(req.page.id) });
  });

  const songFile = (req, res, next) => {
    const d = req.form.data;
    req.song = [...d.want, ...Object.values(d.mom).map((m) => m.song)].find((x) => x?.id === req.params.song);
    if (!req.song?.file || !files.enabled) return res.status(404).json({ error: "Файл уже видалено." });
    next();
  };
  router.get("/mine/forms/:id/file/:song", mine, songFile, (req, res) => res.redirect(302, files.link(req.song, req.query.download === "1")));
  // Пульт відкриває файл у браузері телефона, де входу немає, тож бере готове тимчасове посилання.
  router.get("/mine/forms/:id/file/:song/link", mineOrPult, songFile, (req, res) => res.json({ url: files.link(req.song, false) }));

  // ---- Приклад без підписки ----
  const perVisitor = rateLimit({ windowMs: 60 * 1000, limit: 120, keyGenerator: networkKey, standardHeaders: true, legacyHeaders: false, message: { error: "Забагато запитів. Спробуйте за хвилину." } });
  const sample = (f) => ({ dj: "DJ Максим", files: "sample", form: view(f), sheet: full({ ...f, id: Sample.CODE, code: Sample.CODE }), state: Sample.pack(f, jwtSecret) });
  router.get(`/a/${Sample.CODE}`, perVisitor, (req, res) => res.json(sample(Sample.seed())));
  router.get(`/a/${Sample.CODE}/search`, perVisitor, async (req, res) => {
    const found = await music.search(String(req.query.q || "").slice(0, 80));
    res.json({ off: found === null, tracks: found || [] });
  });
  router.post(`/a/${Sample.CODE}`, perVisitor, (req, res) => {
    const f = Sample.unpack(req.body?.state, jwtSecret);
    if (req.body?.op === "seen") return res.json(sample({ ...f, changes: [] }));
    const parsed = F.opSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    let r;
    try { r = F.apply(f, parsed.data, { music }); } catch (e) { if (!e.user) throw e; return res.status(400).json({ error: e.message, code: e.code }); }
    const out = { ...sample({ ...f, ...(r.touched && r.data) }), added: r.added };
    if (out.state.length > Sample.MAX_STATE) return res.status(400).json({ error: "У прикладі вже багато пісень. У справжній анкеті місця більше." });
    res.json(out);
  });

  // ---- Замовник. Анкета працює й тоді, коли тариф діджея закінчився: відповіді не мають губитися. ----
  const find = async (code) => {
    if (!/^[a-z0-9]{16}$/.test(String(code))) return null;
    const f = await prisma.djForm.findUnique({ where: { code: String(code) }, include: { page: { include: { user: { select: { status: true } } } } } });
    return f && f.page.user?.status === "ACTIVE" ? f : null;
  };
  const gone = (res) => res.status(404).json({ error: "Ця анкета більше не працює. Напишіть своєму діджею.", code: "gone" });
  const forGuest = (f) => ({ dj: f.page.name, files: files.enabled, form: view(f) });

  router.get("/a/:code", D.perPage(300), async (req, res) => { const f = await find(req.params.code); return f ? res.json(forGuest(f)) : gone(res); });
  router.get("/a/:code/search", D.perPage(120), async (req, res) => {
    if (!(await find(req.params.code))) return gone(res);
    const found = await music.search(String(req.query.q || "").slice(0, 80));
    res.json({ off: found === null, tracks: found || [] });
  });
  router.post("/a/:code/upload", D.perPage(20), async (req, res) => {
    const f = await find(req.params.code);
    if (!f) return gone(res);
    if (!files.enabled) return res.status(503).json({ error: "Завантаження зараз не працює. Спробуйте пізніше." });
    const parsed = Files.uploadSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    try { res.json(files.ticket(f, parsed.data)); } catch (e) { if (!e.user) throw e; res.status(400).json({ error: e.message, code: e.code }); }
  });
  router.post("/a/:code", D.perPage(120), async (req, res) => {
    const parsed = F.opSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    for (let i = 0; i < 6; i++) {
      const f = await find(req.params.code);
      if (!f) return gone(res);
      let r;
      try {
        const ticket = parsed.data.song?.file;
        if (ticket && parsed.data.list === "stop") return res.status(400).json({ error: "Не вийшло. Спробуйте ще раз." });
        r = F.apply(f, parsed.data, { music, file: ticket && (await files.accept(f, ticket)) });
        r.data.hasFiles = Files.keys(r.data.data).length > 0;
      } catch (e) { if (!e.user) throw e; return res.status(400).json({ error: e.message, code: e.code }); }
      if (r.touched) {
        const { count } = await prisma.djForm.updateMany({ where: { id: f.id, version: f.version }, data: r.data });
        if (!count) continue; // наречена й наречений зберегли одночасно — повторюємо на свіжих даних
        files.cleanup(f.data, r.data.data);
        if (r.data.notifyAt) notifier.arm(r.data.notifyAt);
      }
      return res.json({ ...forGuest({ ...f, ...(r.touched && r.data) }), added: r.added });
    }
    res.status(409).json({ error: "Не вдалося зберегти. Спробуйте ще раз." });
  });

  return router;
}

module.exports = { createDjFormsRouter };
