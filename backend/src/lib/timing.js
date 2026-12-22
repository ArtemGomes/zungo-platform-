// Таймінг свята: перевірка даних, шаблони та три види посилань.
const crypto = require("crypto");
const { z } = require("zod");
const { TEMPLATES } = require("./timingTemplates");
const { hasPaidAccess } = require("./access");

const FORMATS = Object.keys(TEMPLATES);
const ROLES = { client: "clientToken", dj: "djToken", edit: "editToken" };
const SAMPLE_TOKEN = "pryklad";

const id = z.string().regex(/^[a-z0-9]{1,24}$/i);
const minute = z.number().int().min(0).max(1439); // час доби
const item = z.object({
  id, text: z.string().max(160).default(""), note: z.string().max(400).default(""),
  time: minute.nullable().default(null), game: z.string().regex(/^[a-z0-9-]{1,40}$/).nullable().default(null),
});
const blocksSchema = z.array(z.object({
  id, type: z.enum(["block", "break"]), title: z.string().max(100).default(""), dur: z.number().int().min(0).max(720),
  pin: minute.nullable().default(null), // зафіксований час початку; без нього блок іде одразу за попереднім
  items: z.array(item).max(40).default([]),
})).max(50);

const date = z.string().regex(/^20\d\d-\d\d-\d\d$/, "Вкажіть дату").refine((s) => { const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s); }, "Некоректна дата");
const head = {
  title: z.string().trim().max(80, "Назва занадто довга").default(""), date,
  format: z.enum(FORMATS, "Оберіть формат свята"), city: z.string().trim().max(60, "Назва міста занадто довга").default(""), startMin: minute,
};
const createSchema = z.object({ ...head, startMin: minute.optional(), base: z.string().max(40).default("template") }); // base: template | id власного таймінгу
const updateSchema = z.object({ ...head, title: z.string().max(80).default(""), city: z.string().max(60).default(""), blocks: blocksSchema, version: z.number().int().positive() });

const newToken = () => crypto.randomBytes(12).toString("base64url").replace(/[-_]/g, "x");
const newTokens = () => Object.fromEntries(Object.values(ROLES).map((k) => [k, newToken()]));
const sid = () => crypto.randomBytes(4).toString("hex");
// Нові id для блоків і пунктів (шаблон або копія).
const freshBlocks = (blocks) => blocks.map((b) => ({ pin: null, ...b, id: sid(), items: b.items.map((i) => ({ note: "", time: null, game: null, ...i, id: sid() })) }));

const summary = (t) => ({ id: t.id, title: t.title, date: t.date, format: t.format, city: t.city, startMin: t.startMin });
const content = (t) => ({ ...summary(t), blocks: t.blocks, version: t.version });
const forOwner = (t) => ({ ...content(t), links: { client: t.clientToken, dj: t.djToken, edit: t.editToken } });

// Що бачить людина за посиланням. Замовнику примітки не надсилаємо взагалі, а не ховаємо на сторінці.
function forRole(t, role) {
  const { id: _id, version, ...rest } = content(t);
  if (role === "edit") return { ...rest, version };
  return { ...rest, version, blocks: t.blocks.map((b) => ({ ...b, items: b.items.map((i) => (role === "dj" ? i : { ...i, note: "" })) })) };
}
function hostInfo(user) {
  const p = user.hostPage;
  return p ? { name: p.name, phone: p.phone, telegram: p.telegram } : { name: user.name || "", phone: "", telegram: "" };
}
function sampleTiming() {
  const t = TEMPLATES.wedding;
  return { title: "", date: null, format: "wedding", city: "", startMin: t.startMin, version: 0, blocks: freshBlocks(t.blocks) };
}

// null — немає; { frozen } — доступ власника закінчився (дані лишаються); інакше { timing, role }.
async function findShared(prisma, token, admins) {
  if (!/^[A-Za-z0-9]{16}$/.test(String(token))) return null;
  const timing = await prisma.timing.findFirst({ where: { OR: Object.values(ROLES).map((k) => ({ [k]: token })) },
    include: { user: { select: { id: true, email: true, name: true, status: true, emailVerifiedAt: true, hostPage: true } } } });
  if (!timing || timing.user.status !== "ACTIVE") return null;
  if (!(await hasPaidAccess(prisma, timing.user, admins))) return { frozen: true };
  return { timing, role: Object.keys(ROLES).find((r) => timing[ROLES[r]] === token) };
}

module.exports = { TEMPLATES, ROLES, SAMPLE_TOKEN, createSchema, updateSchema, newToken, newTokens, freshBlocks, summary, forOwner, forRole, hostInfo, sampleTiming, findShared };
