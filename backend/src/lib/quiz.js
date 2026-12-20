// Вікторини для гри «Вікторина вечора»: перевірка даних, які надсилає ведучий.
const { z } = require("zod");

const THEMES = ["club", "party", "class", "newyear"];
const ANSWER_SECONDS = [10, 15, 20, 30, 45, 60];
const MAX_QUESTIONS = 20;
const MAX_QUIZZES_PER_USER = 30;
const MAX_IMAGE_BYTES = 300 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const text = (max) => z.string().trim().min(1).max(max);

const questionSchema = z.object({
  text: text(200),
  options: z.array(text(80)).min(2).max(4),
  correct: z.number().int().min(0).max(3),
  allCorrect: z.boolean().optional().default(false),
  imageId: z.string().max(40).nullable().optional(),
}).refine((q) => q.correct < q.options.length, { message: "Правильна відповідь поза списком варіантів", path: ["correct"] });

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const FONTS = ["modern", "classic", "fun"];
const COUNTDOWNS = [0, 3, 5];
// Додаткове оформлення поверх базової теми: свій акцентний колір, фон, шрифт, відлік перед питаннями.
const styleSchema = z.object({
  accent: hex.optional(),
  bg: hex.optional(),
  font: z.enum(FONTS).optional(),
  countdown: z.number().int().refine((n) => COUNTDOWNS.includes(n)).optional(),
}).default({});

const quizSchema = z.object({
  title: text(60),
  caption: z.string().trim().max(80).optional().default(""),
  theme: z.enum(THEMES).default("club"),
  style: styleSchema,
  isPublic: z.boolean().optional(),
  answerSeconds: z.number().int().refine((n) => ANSWER_SECONDS.includes(n), "Некоректний час").default(20),
  questions: z.array(questionSchema).min(1).max(MAX_QUESTIONS),
});

module.exports = { FONTS, COUNTDOWNS, THEMES, ANSWER_SECONDS, MAX_QUESTIONS, MAX_QUIZZES_PER_USER, MAX_IMAGE_BYTES, IMAGE_TYPES, quizSchema };
