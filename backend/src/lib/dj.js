// Розділ «Для діджея»: сторінка гостя за постійним QR-кодом, черга пісень, відгуки та заявки.
const crypto = require("crypto");
const { z } = require("zod");
const { rateLimit } = require("express-rate-limit");
const { hostPageSchema } = require("./hostPage");
const { hasPaidAccess, listSubscriptions } = require("./access");
const { norm } = require("./music");
const { createPultUser } = require("./telegramApp");

const EVENING_MS = 16 * 60 * 60 * 1000; // забутий вечір закривається сам
const SONGS_PER_GUEST = 3, SONG_WINDOW_MS = 15 * 60 * 1000;
const MAX_QUEUE = 300, MAX_FEEDBACK = 1000;
const SHOW_MS = 12 * 1000; // скільки присвята висить на великому екрані
const PLAYING_MS = 3 * 60 * 1000; // скільки видно плашку «Зараз грає»
const KEEP_FEEDBACK_MS = 365 * 24 * 60 * 60 * 1000;

// Чайові: лише відомі платіжні сервіси, щоб через сторінку не можна було видати чужий сайт за оплату.
const TIP_HOSTS = ["monobank.ua", "privat24.ua", "privatbank.ua", "wayforpay.com", "paypal.me", "paypal.com", "revolut.me", "buymeacoffee.com", "ko-fi.com"];
const tipUrl = z.string().trim().max(300).default("").transform((v, ctx) => {
  if (!v) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (u.protocol === "https:" && !u.username && TIP_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) return u.href;
  } catch { /* нижче — спільна помилка */ }
  ctx.addIssue({ code: "custom", message: "Посилання для чайових має вести на monobank, Приват24, WayForPay, PayPal або Revolut" });
  return z.NEVER;
});
const { phone, telegram, instagram } = hostPageSchema.shape;
const line = (max) => z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(max));
const settingsSchema = z.object({
  name: line(60).refine((v) => v.length >= 2, "Вкажіть ім’я, яке побачать гості"),
  phone, telegram, instagram, tipUrl,
  ban: z.array(line(60)).max(200, "Список «Не ставити» — до 200 рядків").default([]).transform((l) => [...new Set(l.filter((x) => norm(x).length >= 2))]),
});
const need = (max, msg) => line(max).refine((v) => v.length > 0, msg);
const songSchema = z.object({ track: z.string().max(40).optional(), own: line(120).optional(), name: need(30, "Вкажіть ваше ім’я"), dedication: line(120).default("") });
const reviewSchema = z.object({ stars: z.number("Поставте оцінку зірочками").int().min(1).max(5), text: line(400).default(""), name: need(30, "Вкажіть ваше ім’я") });
const leadSchema = z.object({ name: need(30, "Вкажіть ваше ім’я"), phone: phone.refine((v) => v.length > 0, "Вкажіть телефон"), date: line(40).default("") });

const newCode = () => Array.from(crypto.randomBytes(8), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
const hashGuest = (s) => crypto.createHash("sha256").update(String(s)).digest("hex").slice(0, 32);

async function ensureDjPage(prisma, user) {
  const mine = await prisma.djPage.findUnique({ where: { userId: user.id } });
  if (mine) return mine;
  for (let i = 0; i < 5; i++) {
    try {
      return await prisma.djPage.create({ data: { userId: user.id, code: newCode(), name: (user.name || "").trim().slice(0, 60) || "Діджей" } });
    } catch (e) {
      const again = await prisma.djPage.findUnique({ where: { userId: user.id } });
      if (again) return again;
      if (e.code !== "P2002") throw e;
    }
  }
  throw new Error("Не вдалося створити сторінку діджея");
}

const isOn = (p, now = Date.now()) => Boolean(p.eveningAt && now - new Date(p.eveningAt).getTime() < EVENING_MS);
const shownNow = (p, now = Date.now()) => (isOn(p, now) && p.shown && now - p.shown.at < SHOW_MS ? p.shown : null);
const playingNow = (p, now = Date.now()) => (isOn(p, now) && p.playing && now - p.playing.at < PLAYING_MS ? p.playing : null);
const isBanned = (ban, title, artist) => { const h = ` ${norm(`${title} ${artist}`)} `; return ban.some((b) => h.includes(` ${norm(b)} `)); };

// Доступ закінчився посеред свята: QR і черга працюють до кінця цієї доби (за Києвом),
// а якщо вечір почали ще з доступом і він досі йде — до його завершення.
const kyivDay = (d) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });
async function canUse(prisma, user, admins, page, now = new Date()) {
  if (await hasPaidAccess(prisma, user, admins, now)) return true;
  const ended = (await listSubscriptions(prisma, user.id)).filter((s) => s.status === "ACTIVE" && s.endsAt && s.endsAt <= now).map((s) => s.endsAt.getTime());
  if (!ended.length) return false;
  const last = Math.max(...ended);
  return kyivDay(last) === kyivDay(now) || Boolean(page && isOn(page, now.getTime()) && new Date(page.eveningAt).getTime() < last);
}

// null — такого коду немає. frozen: доступ закінчився, сторінка закрита й сама відкриється за тим самим кодом, щойно доступ з'явиться.
async function findGuestPage(prisma, code, admins = []) {
  if (!/^[a-z0-9]{8}$/.test(String(code))) return null;
  const p = await prisma.djPage.findUnique({ where: { code: String(code) }, include: { user: { select: { id: true, email: true, status: true, emailVerifiedAt: true, telegramChatId: true } } } });
  if (!p || p.user?.status !== "ACTIVE") return null;
  return { ...p, frozen: !(await canUse(prisma, p.user, admins, p)) };
}

// Доступ до розділу: підтверджена пошта й тариф.
const ownPage = ({ prisma, requireAuth, admins }) => [requireAuth, async (req, res, next) => {
  if (!req.user.emailVerifiedAt) return res.status(403).json({ error: "Спершу підтвердьте пошту — лист уже у вашій скриньці.", code: "unverified" });
  const page = await prisma.djPage.findUnique({ where: { userId: req.user.id } });
  if (!(await canUse(prisma, req.user, admins, page))) return res.status(403).json({ error: "Розділ для діджея доступний з будь-яким тарифом.", code: "payment" });
  req.page = page || (await ensureDjPage(prisma, req.user));
  next();
}];
// Те саме з телефона (Telegram, /tg/): вхід за ключем пульта. Ставимо лише на дії, які є в пульті; профіль і видалення лишаються на сайті.
const ownOrPult = ({ prisma, requireAuth, jwtSecret, admins }) => {
  const pultUser = createPultUser({ prisma, jwtSecret });
  return ownPage({ prisma, admins, requireAuth: async (req, res, next) => {
    const key = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
    if (!key) return requireAuth(req, res, next);
    req.user = await pultUser(key);
    if (!req.user) return res.status(401).json({ code: "auth", error: "Закрийте пульт і відкрийте його ще раз кнопкою в боті." });
    req.pult = true;
    next();
  } });
};
const perPage = (n) => rateLimit({ windowMs: 60 * 1000, limit: n, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => `${req.method}${req.route?.path}${req.params.code}`, message: { error: "Забагато запитів. Спробуйте за хвилину." } });

async function purge(prisma, now = Date.now()) {
  const old = new Date(now - EVENING_MS);
  await prisma.songRequest.deleteMany({ where: { createdAt: { lt: old } } });
  await prisma.djPage.updateMany({ where: { eveningAt: { lt: old } }, data: { eveningAt: null, eventTitle: "", shown: null, playing: null } });
  const year = new Date(now - KEEP_FEEDBACK_MS);
  await prisma.djFeedback.deleteMany({ where: { createdAt: { lt: year } } });
  // Анкета живе ще рік після свята.
  await prisma.djForm.deleteMany({ where: { updatedAt: { lt: year }, date: { lt: kyivDay(year) } } });
}
function startPurge(prisma) {
  const run = () => purge(prisma).catch((e) => console.error("Не вдалося прибрати старі дані діджея:", e.message));
  run();
  setInterval(run, 60 * 60 * 1000).unref();
}

module.exports = { SONGS_PER_GUEST, SONG_WINDOW_MS, MAX_QUEUE, MAX_FEEDBACK, SHOW_MS, PLAYING_MS, EVENING_MS, settingsSchema, songSchema, reviewSchema, leadSchema, hashGuest, ensureDjPage, ownPage, ownOrPult, perPage, line, kyivDay, isOn, shownNow, playingNow, isBanned, canUse, findGuestPage, purge, startPurge };
