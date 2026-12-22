// Таймінг свята: перевірка даних, шаблони та три види посилань.
const crypto = require("crypto");
const { z } = require("zod");
const { TEMPLATES } = require("./timingTemplates");
const { hasPaidAccess } = require("./access");

const FORMATS = Object.keys(TEMPLATES);
const ROLES = { client: "clientToken", dj: "djToken", edit: "editToken" };
const SAMPLE_TOKEN = "pryklad";
const MAX_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const id = z.string().regex(/^[a-z0-9]{1,24}$/i);
const clock = z.number().int().min(0).max(1439).nullable().default(null); // час доби в хвилинах
const text = (max) => z.string().max(max).default("");
const item = z.object({
  id, text: text(200), time: clock, list: text(4000), game: z.string().regex(/^[a-z0-9-]{1,40}$/).nullable().default(null),
  team: text(400), kind: z.enum(["", "music", "light", "video", "effect", "warn"]).default(""), // примітка для команди та її вид
  me: text(400), // лише для власника
});
const block = z.object({
  id, type: z.enum(["block", "break"]), title: text(120), place: text(80),
  start: clock,                                                    // зафіксований початок; null — одразу за попереднім блоком
  dur: z.number().int().min(0).max(1440).nullable().default(null), // null — до початку наступного
  items: z.array(item).max(60).default([]),
});
const daysSchema = z.array(z.object({ blocks: z.array(block).max(60) })).min(1).max(MAX_DAYS);

const toMs = (s) => Date.parse(`${s}T00:00:00Z`);
const date = z.string().regex(/^20\d\d-\d\d-\d\d$/, "Перевірте дату: рік має бути з чотирьох цифр, наприклад 2026").refine((s) => !Number.isNaN(toMs(s)) && new Date(toMs(s)).toISOString().startsWith(s), "Некоректна дата");
const dayCount = (d) => Math.round((toMs(d.endDate) - toMs(d.date)) / DAY_MS) + 1;
const inRange = (d) => dayCount(d) >= 1 && dayCount(d) <= MAX_DAYS;
const head = { title: text(100), date, endDate: date, format: z.enum(FORMATS, "Оберіть формат свята"), formatName: text(60), city: text(60), venue: text(100), guests: text(40), style: text(100) };

// base: template | id власного таймінгу. start — початок першого дня.
const createSchema = z.object({ ...head, endDate: date.optional(), start: z.number().int().min(0).max(1439).optional(), base: z.string().max(40).default("template") })
  .transform((d) => ({ ...d, endDate: d.endDate || d.date })).refine(inRange, `Кінець має бути не раніше початку, до ${MAX_DAYS} днів`);
const updateSchema = z.object({ ...head, teamNote: text(2000), myNote: text(2000), days: daysSchema, version: z.number().int().positive() })
  .refine((d) => inRange(d) && dayCount(d) === d.days.length, "Кількість днів не збігається з датами");

const newToken = () => crypto.randomBytes(12).toString("base64url").replace(/[-_]/g, "x");
const newTokens = () => Object.fromEntries(Object.values(ROLES).map((k) => [k, newToken()]));
const sid = () => crypto.randomBytes(4).toString("hex");
// Повний блок із новими id (для шаблону або копії).
const freshBlocks = (blocks) => blocks.map((b) => ({ place: "", start: null, ...b, id: sid(),
  items: b.items.map((i) => ({ time: null, list: "", game: null, team: "", kind: "", me: "", ...i, id: sid() })) }));

function templateDays(format, count, start) {
  const t = TEMPLATES[format];
  const from = start ?? t.start;
  return Array.from({ length: count }, (_, i) => {
    // У конференції дні схожі, тож шаблон на кожен; для решти другий день зазвичай зовсім інший.
    const blocks = freshBlocks(i === 0 || format === "conference" ? t.blocks : TEMPLATES.other.blocks.slice(0, 2));
    blocks[0].start = from;
    return { blocks };
  });
}
// Копія: ті самі блоки; якщо вказано новий початок, зсуваємо весь зафіксований час першого дня.
function copyDays(days, count, start) {
  const out = Array.from({ length: count }, (_, i) => ({ blocks: freshBlocks(days[i]?.blocks || []) }));
  const first = out[0].blocks[0]?.start;
  if (start != null && first != null && start !== first) {
    const move = (v) => (v == null ? null : (v + start - first + 1440) % 1440);
    for (const b of out[0].blocks) { b.start = move(b.start); for (const i of b.items) i.time = move(i.time); }
  }
  return out;
}

const mapItems = (days, fn) => days.map((d) => ({ blocks: d.blocks.map((b) => ({ ...b, items: b.items.map(fn) })) }));
const summary = (t) => ({ id: t.id, title: t.title, date: t.date, endDate: t.endDate, format: t.format, formatName: t.formatName, city: t.city, venue: t.venue });
const shared = (t) => ({ title: t.title, date: t.date, endDate: t.endDate, format: t.format, formatName: t.formatName, city: t.city, venue: t.venue, guests: t.guests, style: t.style, version: t.version });
const forOwner = (t) => ({ id: t.id, ...shared(t), teamNote: t.teamNote, myNote: t.myNote, days: t.days, links: { client: t.clientToken, dj: t.djToken, edit: t.editToken } });

// Що бачить людина за посиланням. Приховане не надсилаємо взагалі, а не ховаємо на сторінці.
function forRole(t, role) {
  if (role === "client") return { ...shared(t), days: mapItems(t.days, ({ me: _m, team: _t, kind: _k, ...i }) => i) };
  return { ...shared(t), teamNote: t.teamNote, days: mapItems(t.days, ({ me: _m, ...i }) => i) };
}
// Співведучий не бачить особистих приміток власника, тож і стерти їх своїм збереженням не може.
function keepPrivate(data, current) {
  const mine = new Map(current.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => [i.id, i.me]))));
  return { ...data, myNote: current.myNote, days: mapItems(data.days, (i) => ({ ...i, me: mine.get(i.id) || "" })) };
}
function hostInfo(user) {
  const p = user.hostPage;
  return p ? { name: p.name, phone: p.phone, telegram: p.telegram } : { name: user.name || "", phone: "", telegram: "" };
}
const sampleTiming = () => ({ title: "", date: null, endDate: null, format: "wedding", formatName: "", city: "", venue: "", guests: "", style: "", teamNote: "", version: 0, days: templateDays("wedding", 1) });

// null — немає; { frozen } — доступ власника закінчився (дані лишаються); інакше { timing, role }.
async function findShared(prisma, token, admins) {
  if (!/^[A-Za-z0-9]{16}$/.test(String(token))) return null;
  const timing = await prisma.timing.findFirst({ where: { OR: Object.values(ROLES).map((k) => ({ [k]: token })) },
    include: { user: { select: { id: true, email: true, name: true, status: true, emailVerifiedAt: true, hostPage: true } } } });
  if (!timing || timing.user.status !== "ACTIVE") return null;
  if (!(await hasPaidAccess(prisma, timing.user, admins))) return { frozen: true };
  return { timing, role: Object.keys(ROLES).find((r) => timing[ROLES[r]] === token) };
}

module.exports = { TEMPLATES, ROLES, SAMPLE_TOKEN, createSchema, updateSchema, dayCount, newToken, newTokens, templateDays, copyDays, keepPrivate, summary, forOwner, forRole, hostInfo, sampleTiming, findShared };
