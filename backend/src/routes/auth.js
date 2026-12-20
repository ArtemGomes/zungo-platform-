const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");
const { generateToken, hashToken } = require("../lib/tokens");
const { getAccess, getDemo, isAdmin } = require("../lib/access");
const { createRequireAuth, COOKIE_NAME } = require("../middleware/requireAuth");

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BCRYPT_COST = 12;

const email = z.string().trim().toLowerCase().email("Некоректна електронна пошта").max(254);
const password = z.string().min(8, "Пароль має містити щонайменше 8 символів").max(72, "Пароль занадто довгий");
const name = z.string().trim().min(1, "Вкажіть ім’я").max(40, "Ім’я занадто довге");
const token = z.string().min(10).max(200);

const schemas = {
  register: z.object({ name, email, password }),
  login: z.object({ email, password: z.string().min(1).max(72) }),
  emailOnly: z.object({ email }),
  tokenOnly: z.object({ token }),
  reset: z.object({ token, password }),
  profile: z.object({ name }),
};

function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, emailVerified: Boolean(user.emailVerifiedAt) };
}

function createAuthRouter({ prisma, mailer, jwtSecret, isProduction = false, admins = [] }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  // Hash used to keep login timing similar when the user does not exist.
  const dummyHash = bcrypt.hashSync("funhost-dummy-password", BCRYPT_COST);

  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: true, legacyHeaders: false,
    message: { error: "Забагато спроб. Спробуйте пізніше." } });
  router.use(limiter);

  const parse = (schema, req, res) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      res.status(400).json({ error: result.error.issues[0].message });
      return null;
    }
    return result.data;
  };

  async function issueToken(userId, type, ttlMs) {
    const raw = generateToken();
    await prisma.emailToken.create({
      data: { tokenHash: hashToken(raw), type, userId, expiresAt: new Date(Date.now() + ttlMs) },
    });
    return raw;
  }

  // Marks a token as used exactly once; returns the token row or null.
  async function consumeToken(raw, type) {
    const row = await prisma.emailToken.findUnique({ where: { tokenHash: hashToken(raw) } });
    if (!row || row.type !== type || row.usedAt || row.expiresAt < new Date()) return null;
    const { count } = await prisma.emailToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    return count === 1 ? row : null;
  }

  function setSession(res, user) {
    const jwtToken = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: Math.floor(SESSION_TTL_MS / 1000) });
    res.cookie(COOKIE_NAME, jwtToken, { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: SESSION_TTL_MS, path: "/" });
  }

  const genericSent = { message: "Якщо така адреса є в системі, ми надіслали лист." };

  router.post("/register", async (req, res) => {
    const data = parse(schemas.register, req, res);
    if (!data) return;
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (!existing) {
      const passwordHash = await bcrypt.hash(data.password, BCRYPT_COST);
      const user = await prisma.user.create({ data: { name: data.name, email: data.email, passwordHash } });
      const raw = await issueToken(user.id, "VERIFY_EMAIL", VERIFY_TTL_MS);
      await mailer.sendVerification(user.email, user.name || "друже", raw);
    }
    // Same answer whether or not the email is already registered (no account enumeration).
    res.status(201).json({ message: "Перевірте пошту: ми надіслали лист для підтвердження." });
  });

  router.post("/verify-email", async (req, res) => {
    const data = parse(schemas.tokenOnly, req, res);
    if (!data) return;
    const row = await consumeToken(data.token, "VERIFY_EMAIL");
    if (!row) return res.status(400).json({ error: "Посилання недійсне або застаріло" });
    await prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } });
    res.json({ message: "Пошту підтверджено. Тепер можна увійти." });
  });

  router.post("/resend-verification", async (req, res) => {
    const data = parse(schemas.emailOnly, req, res);
    if (!data) return;
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (user && !user.emailVerifiedAt) {
      const raw = await issueToken(user.id, "VERIFY_EMAIL", VERIFY_TTL_MS);
      await mailer.sendVerification(user.email, user.name || "друже", raw);
    }
    res.json(genericSent);
  });

  async function fullUser(user) {
    const access = await getAccess(prisma, user.id);
    const demo = await getDemo(prisma, user.id);
    return { ...publicUser(user), isAdmin: isAdmin(user, admins), access: { active: access.active, until: access.until, pendingDayPasses: access.pendingDayPasses, demo: { available: demo.available, active: demo.active, until: demo.until } } };
  }

  router.post("/login", async (req, res) => {
    const data = parse(schemas.login, req, res);
    if (!data) return;
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    const ok = await bcrypt.compare(data.password, user ? user.passwordHash : dummyHash);
    if (!user || !ok) return res.status(401).json({ error: "Невірна пошта або пароль" });
    if (user.status === "SUSPENDED") return res.status(403).json({ error: "Акаунт заблоковано. Зверніться до підтримки." });
    if (!user.emailVerifiedAt) {
      return res.status(403).json({ code: "EMAIL_NOT_VERIFIED", error: "Підтвердіть електронну пошту перед входом" });
    }
    setSession(res, user);
    res.json({ user: await fullUser(user) });
  });

  router.post("/logout", (req, res) => {
    res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", secure: isProduction, path: "/" });
    res.json({ message: "Ви вийшли з акаунта" });
  });

  router.get("/me", requireAuth, async (req, res) => {
    res.json({ user: await fullUser(req.user) });
  });

  router.patch("/me", requireAuth, async (req, res) => {
    const data = parse(schemas.profile, req, res);
    if (!data) return;
    const user = await prisma.user.update({ where: { id: req.user.id }, data: { name: data.name } });
    res.json({ user: await fullUser(user) });
  });

  router.post("/forgot-password", async (req, res) => {
    const data = parse(schemas.emailOnly, req, res);
    if (!data) return;
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (user) {
      const raw = await issueToken(user.id, "RESET_PASSWORD", RESET_TTL_MS);
      await mailer.sendPasswordReset(user.email, user.name || "друже", raw);
    }
    res.json(genericSent);
  });

  router.post("/reset-password", async (req, res) => {
    const data = parse(schemas.reset, req, res);
    if (!data) return;
    const row = await consumeToken(data.token, "RESET_PASSWORD");
    if (!row) return res.status(400).json({ error: "Посилання недійсне або застаріло" });
    const passwordHash = await bcrypt.hash(data.password, BCRYPT_COST);
    // A reset link proves access to the mailbox, so the email counts as verified too.
    await prisma.user.update({ where: { id: row.userId }, data: { passwordHash, emailVerifiedAt: new Date() } });
    res.json({ message: "Пароль змінено. Тепер можна увійти." });
  });

  return router;
}

module.exports = { createAuthRouter };
