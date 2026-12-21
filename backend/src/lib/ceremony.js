// «Церемонія нагородження»: перевірка даних, які надсилає ведучий.
const { z } = require("zod");

const THEMES = ["premium", "newyear", "custom"];
const MAX_NOMINATIONS = 12;
const MAX_NOMINEES = 8;
const MAX_PER_USER = 20;
const MAX_PHOTO_CHARS = 90000; // ~65 КБ; клієнт стискає фото до ~360 px

const text = (max) => z.string().trim().min(1).max(max);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const photo = z.string().max(MAX_PHOTO_CHARS).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).nullable().optional();

const nominee = z.object({ name: text(40), role: z.string().trim().max(80).optional().default(""), photo });
const nomination = z.object({
  title: text(60),
  desc: z.string().trim().max(100).optional().default(""),
  nominees: z.array(nominee).min(1).max(MAX_NOMINEES),
  winner: z.number().int().min(0).max(MAX_NOMINEES - 1).nullable().optional().default(null),
}).refine((n) => n.winner == null || n.winner < n.nominees.length, { message: "Переможець поза списком", path: ["winner"] });

const ceremonySchema = z.object({
  title: text(60),
  theme: z.enum(THEMES).default("premium"),
  style: z.object({ bg: hex.optional(), accent: hex.optional(), text: hex.optional() }).default({}),
  nominations: z.array(nomination).min(1).max(MAX_NOMINATIONS),
});

module.exports = { ceremonySchema, THEMES, MAX_PER_USER, MAX_NOMINATIONS, MAX_NOMINEES };
