const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { createRequireAuth } = require("../middleware/requireAuth");
const { ensureHostAccess, getAccess, isAdmin } = require("../lib/access");
const { trackKey } = require("../lib/music");
const { DEMO_COOKIE, COOLDOWN_MS, claim, demoUntil, createNetworkLimit, networkKey } = require("../lib/guestDemo");
const { createPultUser } = require("../lib/telegramApp");
const { createSongNews } = require("../lib/djSongNews");
const D = require("../lib/dj");

const LIVE = ["new", "take"];
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const song = (r) => ({ id: r.id, title: r.title, artist: r.artist, cover: r.cover, votes: r.votes, status: r.status });
// Пісню, вписану своїми словами, решта гостей бачить лише після «Беру»: так у черзі не з'явиться чужий жарт.
const isPublic = (r) => LIVE.includes(r.status) && Boolean(r.artist || r.status === "take");
const byVotes = (a, b) => b.votes - a.votes || new Date(a.createdAt) - new Date(b.createdAt);

// /mine — діджей (власник акаунта), /q/:code — гість за QR-кодом, без акаунта.
function createDjRouter({ prisma, jwtSecret, admins = [], bot, music, isProduction = false, frontendUrl, news = createSongNews({ prisma, bot, frontendUrl }) }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const bad = (res, parsed) => res.status(400).json({ error: parsed.error.issues[0]?.message || "Перевірте поля" });
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  // ---- Діджей ----
  const own = D.ownPage({ prisma, requireAuth, admins });
  // Те саме з телефона (Telegram, /tg/): ключ пульта відкриває лише чергу й перегляд відгуків, а не профіль чи анкети.
  const pultUser = createPultUser({ prisma, jwtSecret });
  const ownOrPult = D.ownPage({ prisma, admins, requireAuth: async (req, res, next) => {
    const key = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
    if (!key) return requireAuth(req, res, next);
    req.user = await pultUser(key);
    if (!req.user) return res.status(401).json({ code: "auth", error: "Закрийте пульт і відкрийте його ще раз кнопкою в боті." });
    req.pult = true;
    next();
  } });
  const settings = (p) => ({ code: p.code, name: p.name, phone: p.phone, telegram: p.telegram, instagram: p.instagram, tipUrl: p.tipUrl, ban: p.ban });
  async function state(p) {
    const on = D.isOn(p);
    const [all, feedback] = await Promise.all([
      on ? prisma.songRequest.findMany({ where: { pageId: p.id } }) : [],
      prisma.djFeedback.findMany({ where: { pageId: p.id }, orderBy: { createdAt: "desc" }, take: 200 }),
    ]);
    const full = (r) => ({ ...song(r), by: r.by, dedication: r.dedication });
    const closed = all.filter((r) => !LIVE.includes(r.status)).sort((a, b) => new Date(b.closedAt || b.createdAt) - new Date(a.closedAt || a.createdAt)).slice(0, 10);
    return { on, eventTitle: on ? p.eventTitle : "", playing: D.playingNow(p), songs: all.filter((r) => LIVE.includes(r.status)).sort(byVotes).map(full), closed: closed.map(full),
      feedback: feedback.map(({ id, kind, name, text, stars, phone, date, createdAt }) => ({ id, kind, name, text, stars, phone, date, createdAt })) };
  }

  router.get("/mine", own, async (req, res) => res.json({ page: settings(req.page), state: await state(req.page), telegram: Boolean(req.user.telegramChatId) }));
  router.get("/mine/state", ownOrPult, async (req, res) => {
    if (req.pult) news.watching(req.page.id);
    res.json({ state: await state(req.page) });
  });
  // Для екрана «Почати вечір» у телефоні: найближчі свята з таймінгів і чи почнеться зараз «день» доступу.
  router.get("/mine/start", ownOrPult, async (req, res) => {
    const day = (shift) => D.kyivDay(Date.now() + shift * 24 * 60 * 60 * 1000);
    const [access, timings] = await Promise.all([
      isAdmin(req.user, admins) ? { active: true } : getAccess(prisma, req.user.id),
      prisma.timing.findMany({ where: { userId: req.user.id, date: { lte: day(1) }, endDate: { gte: day(-1) } }, select: { id: true, title: true }, orderBy: { date: "asc" }, take: 20 }),
    ]);
    res.json({ startsDay: !access.active && access.pendingDayPasses > 0, events: timings.map((t) => ({ id: t.id, title: t.title })) });
  });
  // Великий екран: лише те, що потрібно йому, раз на кілька секунд.
  router.get("/mine/screen", own, (req, res) => res.json({ code: req.page.code, on: D.isOn(req.page), tips: Boolean(req.page.tipUrl), shown: D.shownNow(req.page), playing: D.playingNow(req.page) }));

  router.put("/mine", own, async (req, res) => {
    const parsed = D.settingsSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    res.json({ page: settings(await prisma.djPage.update({ where: { id: req.page.id }, data: parsed.data })) });
  });

  router.post("/mine/evening", ownOrPult, async (req, res) => {
    const id = req.page.id;
    if (!req.body?.on) {
      await prisma.songRequest.deleteMany({ where: { pageId: id } });
      const p = await prisma.djPage.update({ where: { id }, data: { eveningAt: null, eventTitle: "", shown: null, playing: null } });
      return res.json({ state: await state(p) });
    }
    if (D.isOn(req.page)) return res.json({ state: await state(req.page) });
    let eventTitle = "";
    if (req.body.timingId) {
      const t = await prisma.timing.findFirst({ where: { id: String(req.body.timingId), userId: req.user.id } });
      if (!t) return res.status(404).json({ error: "Свято не знайдено" });
      eventTitle = String(t.title || "").slice(0, 100);
    }
    // Невикористаний «день» починає відлік саме тут, як і при запуску гри.
    if (!isAdmin(req.user, admins) && !(await ensureHostAccess(prisma, req.user.id))) return res.status(403).json({ error: "Доступ закінчився. Оберіть тариф, щоб почати вечір.", code: "payment" });
    await prisma.songRequest.deleteMany({ where: { pageId: id } });
    const p = await prisma.djPage.update({ where: { id }, data: { eveningAt: new Date(), eventTitle, shown: null, playing: null } });
    res.json({ state: await state(p) });
  });

  router.post("/mine/songs/:id", ownOrPult, async (req, res) => {
    const status = String(req.body?.status);
    if (!["new", "take", "done", "no"].includes(status)) return res.status(400).json({ error: "Некоректний запит" });
    const where = { id: String(req.params.id), pageId: req.page.id }, live = LIVE.includes(status);
    await prisma.songRequest.updateMany({ where, data: { status, closedAt: live ? null : new Date() } });
    const r = await prisma.songRequest.findFirst({ where });
    let page = req.page;
    // «Зараз грає» виводить плашку на екран; повернули пісню в чергу — плашка зникає.
    if (r && status === "done") page = await prisma.djPage.update({ where: { id: page.id }, data: { playing: { id: r.id, title: r.title, artist: r.artist, cover: r.cover, by: r.by, dedication: r.dedication, at: Date.now() } } });
    else if (r && page.playing && page.playing.id === r.id) page = await prisma.djPage.update({ where: { id: page.id }, data: { playing: null } });
    res.json({ state: await state(page) });
  });
  router.delete("/mine/playing", ownOrPult, async (req, res) => res.json({ state: await state(await prisma.djPage.update({ where: { id: req.page.id }, data: { playing: null } })) }));
  router.post("/mine/songs/:id/show", ownOrPult, async (req, res) => {
    const r = await prisma.songRequest.findFirst({ where: { id: String(req.params.id), pageId: req.page.id } });
    if (!r || !r.dedication) return res.status(404).json({ error: "Присвяти вже немає" });
    await prisma.djPage.update({ where: { id: req.page.id }, data: { shown: { title: r.title, by: r.by, text: r.dedication, at: Date.now() } } });
    res.json({ ok: true });
  });
  router.delete("/mine/feedback/:id", own, async (req, res) => {
    await prisma.djFeedback.deleteMany({ where: { id: String(req.params.id), pageId: req.page.id } });
    res.json({ state: await state(req.page) });
  });

  // Пробний екран без підписки: 5 хвилин на добу (той самий підписаний cookie, що й у демо ігор) і до 10 нових на мережу.
  const trialNetwork = createNetworkLimit(10);
  router.post("/trial", rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, keyGenerator: networkKey, standardHeaders: true, legacyHeaders: false, message: { error: "Забагато спроб. Спробуйте пізніше." } }), (req, res) => {
    const r = claim(req.cookies?.[DEMO_COOKIE], jwtSecret, "dj-screen");
    if (!r.token || (r.fresh && !trialNetwork.take(networkKey(req)))) return res.status(429).json({ error: "Пробний перегляд на сьогодні вичерпано.", code: "used" });
    res.cookie(DEMO_COOKIE, r.token, { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: COOLDOWN_MS, path: "/" });
    res.json({ leftMs: Math.max(0, demoUntil(r.token, jwtSecret, "dj-screen") - Date.now()) });
  });

  // ---- Гість. Увесь зал зазвичай в одній мережі Wi-Fi, тож ліміт рахуємо на сторінку, а не на IP. ----
  const limit = D.perPage;
  async function guestPage(req, res, next) {
    req.page = await D.findGuestPage(prisma, req.params.code, admins);
    if (!req.page) return res.status(404).json({ error: "Цей QR-код не працює. Попросіть діджея показати новий." });
    const key = req.get("x-guest-key") || "";
    req.guest = /^[A-Za-z0-9_-]{16,64}$/.test(key) ? D.hashGuest(key) : null;
    next();
  }
  const open = (req, res, next) => (req.page.frozen ? res.status(403).json({ error: "Ця сторінка зараз недоступна." }) : req.guest ? next() : res.status(400).json({ error: "Оновіть сторінку й спробуйте ще раз." }));
  const evening = (req, res, next) => (D.isOn(req.page) ? next() : res.status(409).json({ error: "Вечір уже завершено, пісні більше не приймають.", code: "off" }));

  async function guestState(p, guest) {
    if (p.frozen) return { name: p.name, frozen: true, on: false };
    const on = D.isOn(p);
    const songs = on ? await prisma.songRequest.findMany({ where: { pageId: p.id }, include: { voteList: { where: { guest: guest || "" } } } }) : [];
    const playing = D.playingNow(p), mark = (r) => ({ ...song(r), status: playing && playing.id === r.id ? "playing" : r.status });
    const recent = songs.filter((r) => r.guest === guest && Date.now() - new Date(r.createdAt) < D.SONG_WINDOW_MS);
    return {
      name: p.name, phone: p.phone, telegram: p.telegram, instagram: p.instagram, frozen: false, on, eventTitle: on ? p.eventTitle : "", tipUrl: p.tipUrl,
      left: Math.max(0, D.SONGS_PER_GUEST - recent.length),
      playing: playing && { title: playing.title, artist: playing.artist, cover: playing.cover },
      songs: songs.filter(isPublic).sort(byVotes).slice(0, 50).map((r) => ({ ...song(r), voted: r.voteList.length > 0 })),
      mine: guest ? songs.filter((r) => r.guest === guest).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 10).map(mark) : [],
    };
  }
  router.get("/q/:code", limit(6000), guestPage, async (req, res) => res.json(await guestState(req.page, req.guest)));

  router.get("/q/:code/search", limit(1200), guestPage, open, evening, async (req, res) => {
    const found = await music.search(String(req.query.q || "").slice(0, 80));
    res.json({ off: found === null, tracks: (found || []).map((t) => ({ ...t, banned: D.isBanned(req.page.ban, t.title, t.artist) })) });
  });

  router.post("/q/:code/songs", limit(300), guestPage, open, evening, async (req, res) => {
    const parsed = D.songSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    const { track, own: words, name, dedication } = parsed.data;
    const t = track ? music.get(track) : words ? { title: words, artist: "", cover: "" } : null;
    if (!t) return res.status(400).json({ error: "Знайдіть пісню ще раз і виберіть її зі списку.", code: "search" });
    if (D.isBanned(req.page.ban, t.title, t.artist)) return res.status(400).json({ error: "Цю пісню сьогодні не граємо. Оберіть іншу." });
    const pageId = req.page.id, key = trackKey(t);
    const same = await prisma.songRequest.findFirst({ where: { pageId, key, status: { in: LIVE } } });
    if (same) {
      await vote(same.id, req.guest, true);
      if (dedication && !same.dedication) await prisma.songRequest.updateMany({ where: { id: same.id, dedication: "" }, data: { dedication, by: name } });
      return res.json({ joined: true, ...(await guestState(req.page, req.guest)) });
    }
    if ((await prisma.songRequest.count({ where: { pageId, guest: req.guest, createdAt: { gt: new Date(Date.now() - D.SONG_WINDOW_MS) } } })) >= D.SONGS_PER_GUEST)
      return res.status(429).json({ error: "Ви вже замовили 3 пісні. Нову можна буде за кілька хвилин.", code: "limit" });
    if ((await prisma.songRequest.count({ where: { pageId, status: { in: LIVE } } })) >= D.MAX_QUEUE) return res.status(429).json({ error: "Черга вже повна. Проголосуйте за пісню зі списку." });
    const added = await prisma.songRequest.create({ data: { pageId, key, title: t.title, artist: t.artist, cover: t.cover, by: name, dedication, guest: req.guest, voteList: { create: { guest: req.guest } } } });
    if (req.page.user.telegramChatId) news.add(pageId, added.id);
    res.status(201).json({ joined: false, ...(await guestState(req.page, req.guest)) });
  });

  async function vote(requestId, guest, on) {
    if (on) {
      try { await prisma.songVote.create({ data: { requestId, guest } }); } catch (e) { if (e.code === "P2002") return; throw e; }
    } else if (!(await prisma.songVote.deleteMany({ where: { requestId, guest } })).count) return;
    await prisma.songRequest.updateMany({ where: { id: requestId }, data: { votes: { increment: on ? 1 : -1 } } });
  }
  router.post("/q/:code/songs/:id/vote", limit(1500), guestPage, open, evening, async (req, res) => {
    const r = await prisma.songRequest.findFirst({ where: { id: String(req.params.id), pageId: req.page.id, status: { in: LIVE } } });
    if (r) await vote(r.id, req.guest, Boolean(req.body?.on));
    res.json(await guestState(req.page, req.guest));
  });

  async function feedback(req, res, data, note) {
    const pageId = req.page.id;
    if ((await prisma.djFeedback.count({ where: { pageId } })) >= D.MAX_FEEDBACK) return res.status(429).json({ error: "Зараз не вдалося надіслати. Напишіть діджею напряму." });
    await prisma.djFeedback.create({ data: { pageId, ...data } });
    if (bot && req.page.user.telegramChatId) bot.sendMessage(req.page.user.telegramChatId, note).catch(() => {});
    res.status(201).json({ ok: true });
  }
  router.post("/q/:code/review", limit(60), guestPage, open, async (req, res) => {
    const parsed = D.reviewSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    const { stars, text, name } = parsed.data;
    await feedback(req, res, { kind: "review", stars, text, name }, `<b>Новий відгук</b>\n${stars} з 5, ${esc(name)}${text ? `\n${esc(text)}` : ""}`);
  });
  router.post("/q/:code/lead", limit(30), guestPage, open, async (req, res) => {
    const parsed = D.leadSchema.safeParse(req.body ?? {});
    if (!parsed.success) return bad(res, parsed);
    const { name, phone, date } = parsed.data;
    await feedback(req, res, { kind: "lead", name, phone, date }, `<b>Заявка: вас хочуть запросити</b>\n${esc(name)}, ${esc(phone)}${date ? `\nКоли: ${esc(date)}` : ""}`);
  });

  return router;
}

module.exports = { createDjRouter };
