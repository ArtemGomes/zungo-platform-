// Анкети гостей свята для гри «Хто серед нас».
const crypto = require("crypto");
const { z } = require("zod");
const { newToken } = require("./timing");
const { hasPaidAccess } = require("./access");

const MAX_GUESTS = 500;
const KEEP_DAYS = 7;               // скільки днів після свята зберігаємо анкети
const PHOTO_MAX_B64 = 60000;       // ~45 КБ: телефон стискає до 320×320 JPEG
const DAY_MS = 24 * 60 * 60 * 1000;

function decodePhoto(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m || m[1].length > PHOTO_MAX_B64) return null;
  const buf = Buffer.from(m[1], "base64");
  return buf.length >= 100 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? buf : null;
}
const clean = (max) => z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(max));
const profileSchema = z.object({ name: clean(24), fact: clean(140), canPick: z.boolean().default(true), photo: z.string().max(PHOTO_MAX_B64 + 40).optional() });
const presetSchema = z.object({ title: clean(60), questions: z.array(clean(120)).min(1).max(40) });

const hashSecret = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const newSecret = () => crypto.randomBytes(24).toString("base64url");
const view = (g) => ({ id: g.id, name: g.name, fact: g.fact, canPick: g.canPick, photo: `${g.id}.${g.photoRev}` });
const FIELDS = { id: true, name: true, fact: true, canPick: true, hidden: true, photoRev: true, secretHash: true };

// QR-код свята створюється при першому зверненні й більше не змінюється.
async function guestToken(prisma, timing) {
  if (timing.guestToken) return timing.guestToken;
  await prisma.timing.updateMany({ where: { id: timing.id, guestToken: null }, data: { guestToken: newToken() } });
  return (await prisma.timing.findFirst({ where: { id: timing.id } })).guestToken;
}
// null | { closed } | timing. closed: доступ ведучого закінчився або анкети цього свята вже видалено.
async function findEvent(prisma, token, admins, now = Date.now()) {
  if (!/^[A-Za-z0-9]{16}$/.test(String(token))) return null;
  const t = await prisma.timing.findFirst({ where: { guestToken: String(token) }, include: { user: { select: { id: true, email: true, status: true, emailVerifiedAt: true } } } });
  if (!t || t.user.status !== "ACTIVE") return null;
  if (expired(t.endDate, now) || !(await hasPaidAccess(prisma, t.user, admins))) return { closed: true };
  return t;
}
const expired = (endDate, now = Date.now()) => now > Date.parse(`${endDate}T00:00:00Z`) + (KEEP_DAYS + 1) * DAY_MS;

async function purgeOld(prisma, now = Date.now()) {
  const before = new Date(now - (KEEP_DAYS + 1) * DAY_MS).toISOString().slice(0, 10);
  return prisma.eventGuest.deleteMany({ where: { timing: { endDate: { lt: before } } } });
}
function startPurge(prisma) {
  const run = () => purgeOld(prisma).catch((e) => console.error("Не вдалося видалити старі анкети гостей:", e.message));
  run();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}

module.exports = { MAX_GUESTS, KEEP_DAYS, FIELDS, decodePhoto, profileSchema, presetSchema, hashSecret, newSecret, view, guestToken, findEvent, purgeOld, startPurge };
