// Вікторини для гри «Вікторина вечора»: перевірка даних, які надсилає ведучий.
const { z } = require("zod");

const THEMES = ["club", "party", "class"];
const ANSWER_SECONDS = [10, 15, 20, 30, 45, 60];
const MAX_QUESTIONS = 20;
const MAX_QUIZZES_PER_USER = 30;
const MAX_IMAGE_BYTES = 300 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const text = (max) => z.string().trim().min(1).max(max);

const questionSchema = z.object({
  text: text(200),
  options: z.array(text(80)).length(4),
  correct: z.number().int().min(0).max(3),
  allCorrect: z.boolean().optional().default(false),
  imageId: z.string().max(40).nullable().optional(),
});

const quizSchema = z.object({
  title: text(60),
  caption: z.string().trim().max(80).optional().default(""),
  theme: z.enum(THEMES).default("club"),
  isPublic: z.boolean().optional(),
  answerSeconds: z.number().int().refine((n) => ANSWER_SECONDS.includes(n), "Некоректний час").default(20),
  questions: z.array(questionSchema).min(1).max(MAX_QUESTIONS),
});

module.exports = { THEMES, ANSWER_SECONDS, MAX_QUESTIONS, MAX_QUIZZES_PER_USER, MAX_IMAGE_BYTES, IMAGE_TYPES, quizSchema };
