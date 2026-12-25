const express = require("express");
// Рахує паролі поза головним потоком: бібліотека на чистому JS на чверть секунди спиняла всі ігри на кожному вході.
const bcrypt = require("@node-rs/bcrypt");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");
const { generateToken, hashToken } = require("../lib/tokens");
const { getAccess, getDemo, isAdmin, PLANS } = require("../lib/access");
const { createRequireAuth, COOKIE_NAME } = require("../middleware/requireAuth");
const { GAME_NAMES } = require("../lib/gameNames");
const { referralForSignup } = require("../lib/referrals");
const promos = require("../lib/promos");
const { MAX_DEVICES, SESSION_TTL_MS, createLogins } = require("../lib/logins");

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const BCRYPT = { cost: 12 };

const email = z.string().trim().toLowerCase().email("Некоректна електронна пошта").max(254);
const password = z.string().min(8, "Пароль має містити щонайменше 8 символів").max(72, "Пароль занадто довгий");
const name = z.string().trim().min(1, "Вкажіть ім’я").max(40, "Ім’я занадто довге");
const token = z.string().min(10).max(200);

// Тариф, який людина хотіла оплатити: лист поверне її до нього. Невідоме значення просто ігноруємо.
const plan = z.enum(Object.keys(PLANS)).optional().catch(undefined);

const promo = z.string({ error: "Введіть промокод" }).trim().max(60, "Такого промокоду немає");

const schemas = {
  register: z.object({ name, email, password, plan, promo: promo.optional() }),
  promo: z.object({ code: promo.min(1, "Введіть промокод") }),
  login: z.object({ email, password: z.string().min(1).max(72), replace: z.string().max(60).optional() }),
  emailOnly: z.object({ email, plan }),
  tokenOnly: z.object({ token }),
  reset: z.object({ token, password }),
  profile: z.object({ name }),
  longToken: z.object({ token: z.string().min(10).max(2000) }),
  changePassword: z.object({ currentPassword: z.string().min(1).max(72), newPassword: password }),
  changeEmail: z.object({ newEmail: email, password: z.string().min(1).max(72) }),
};

// Ціни до 23.12.2026: у старих записах журналу суми немає.
const OLD_PRICES = { DAY: 249, MONTH: 749, YEAR: 4990 };

function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, emailVerified: Boolean(user.emailVerifiedAt) };
}

function createAuthRouter({ prisma, mailer, jwtSecret, isProduction = false, admins = [], gameHub }) {
  const router = express.Router();
  const logins = createLogins({ prisma });
  const requireAuth = createRequireAuth({ prisma, jwtSecret, logins });
  // Hash used to keep login timing similar when the user does not exist.
  const dummyHash = bcrypt.hashSync("funhost-dummy-password", BCRYPT);

  // Ліміт стримує перебір паролів і розсилку листів. Читання (GET, зокрема /me на кожній сторінці сайту) не рахуємо:
  // інакше люди в спільному Wi-Fi чи мобільній мережі вичерпують його, і ведучий не може увійти.
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: true, legacyHeaders: false,
    skip: (req) => req.method === "GET",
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

  // jwtid робить кожен вхід унікальним, навіть якщо два пристрої увійшли в ту саму секунду.
  async function setSession(req, res, user) {
    const jwtToken = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: Math.floor(SESSION_TTL_MS / 1000), jwtid: generateToken() });
    await logins.end(req.cookies?.[COOKIE_NAME]);
    await logins.touch({ token: jwtToken, userId: user.id, userAgent: req.headers["user-agent"] });
    res.cookie(COOKIE_NAME, jwtToken, { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: SESSION_TTL_MS, path: "/" });
  }

  const genericSent = { message: "Якщо така адреса є в системі, ми надіслали лист." };

  router.post("/register", async (req, res) => {
    const data = parse(schemas.register, req, res);
    if (!data) return;
    // Помилку в промокоді показуємо одразу й до пошуку пошти: відповідь не залежить від того, чи є такий акаунт.
    const promoCheck = data.promo ? await promos.findUsable(prisma, data.promo) : null;
    if (promoCheck?.error) return res.status(400).json({ code: "PROMO", error: promoCheck.error });
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (!existing) {
      const passwordHash = await bcrypt.hash(data.password, BCRYPT);
      // Посилання записуємо в акаунт одразу: лист із підтвердженням часто відкривають на іншому пристрої.
      const referralLinkId = await referralForSignup(prisma, req, data.email);
      const user = await prisma.user.create({ data: { name: data.name, email: data.email, passwordHash, ...(referralLinkId && { referralLinkId }), ...(promoCheck && { signupPromo: promoCheck.promo.code }) } });
      const raw = await issueToken(user.id, "VERIFY_EMAIL", VERIFY_TTL_MS);
      await mailer.sendVerification(user.email, user.name || "друже", raw, data.plan);
    } else if (!existing.emailVerifiedAt) {
      // Попередня спроба могла обірватися вже після створення акаунта, і листа людина не отримала: надсилаємо ще раз.
      const raw = await issueToken(existing.id, "VERIFY_EMAIL", VERIFY_TTL_MS);
      await mailer.sendVerification(existing.email, existing.name || "друже", raw, data.plan);
    }
    // Same answer whether or not the email is already registered (no account enumeration).
    res.status(201).json({ message: "Перевірте пошту: ми надіслали лист для підтвердження." });
  });

  // Промокод із реєстрації спрацьовує лише після підтвердження пошти: вигадані адреси не вичерпають ліміт.
  async function applySignupPromo(user) {
    if (!user?.signupPromo) return "";
    try {
      const done = await promos.redeem(prisma, user, user.signupPromo);
      await prisma.user.update({ where: { id: user.id }, data: { signupPromo: null } });
      return done.error ? `Промокод ${user.signupPromo} не спрацював. ${done.error}. ` : `${done.message} `;
    } catch (e) {
      console.error("Промокод після реєстрації:", e.message);
      return `Промокод ${user.signupPromo} поки не спрацював, введіть його в кабінеті. `;
    }
  }

  router.post("/verify-email", async (req, res) => {
    const data = parse(schemas.tokenOnly, req, res);
    if (!data) return;
    const row = await consumeToken(data.token, "VERIFY_EMAIL");
    if (!row) return res.status(400).json({ error: "Посилання недійсне або застаріло" });
    const user = await prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } });
    res.json({ message: `Пошту підтверджено. ${await applySignupPromo(user)}Тепер можна увійти.` });
  });

  router.post("/resend-verification", async (req, res) => {
    const data = parse(schemas.emailOnly, req, res);
    if (!data) return;
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (user && !user.emailVerifiedAt) {
      const raw = await issueToken(user.id, "VERIFY_EMAIL", VERIFY_TTL_MS);
      await mailer.sendVerification(user.email, user.name || "друже", raw, data.plan);
    }
    res.json(genericSent);
  });

  async function fullUser(user) {
    const access = await getAccess(prisma, user.id);
    const demo = await getDemo(prisma, user.id);
    const discount = promos.discountView(await promos.bestDiscount(prisma, user.id));
    return { ...publicUser(user), discount, isAdmin: isAdmin(user, admins), access: { active: access.active, until: access.until, pendingDayPasses: access.pendingDayPasses, demo: { available: demo.available, active: demo.active, until: demo.until } } };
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
    // Не більше MAX_DEVICES пристроїв: зайвий вхід не забороняємо, а питаємо, де вийти (replace — id вибраного пристрою).
    if (data.replace) await logins.endDevice(user.id, data.replace);
    const others = await logins.others(user.id, req.cookies?.[COOKIE_NAME]);
    if (others.length >= MAX_DEVICES) {
      const games = gameHub.roomsOf(user.id).filter((r) => r.laptop);
      return res.status(409).json({
        code: "DEVICE_LIMIT",
        error: "Ви вже увійшли на двох пристроях. Оберіть, на якому вийти, щоб увійти тут.",
        devices: others.map((d) => ({ id: d.id, name: d.name, lastSeenAt: d.lastSeenAt,
          game: games.filter((r) => r.login === d.tokenHash).map((r) => GAME_NAMES[r.game] || r.game)[0] || null })),
      });
    }
    await setSession(req, res, user);
    res.json({ user: await fullUser(user) });
  });

  router.post("/logout", async (req, res) => {
    await logins.end(req.cookies?.[COOKIE_NAME]);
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

  // Промокод у кабінеті або на сторінці оплати.
  const promoLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, keyGenerator: (req) => req.user.id, standardHeaders: true, legacyHeaders: false,
    message: { error: "Забагато спроб. Спробуйте за 15 хвилин." } });
  router.post("/promo", requireAuth, promoLimiter, async (req, res) => {
    const data = parse(schemas.promo, req, res);
    if (!data) return;
    if (!req.user.emailVerifiedAt) return res.status(403).json({ error: "Спершу підтвердьте електронну пошту" });
    const done = await promos.redeem(prisma, req.user, data.code);
    if (done.error) return res.status(400).json({ error: done.error });
    res.status(201).json({ message: done.message, user: await fullUser(req.user) });
  });

  // Покупки: кожна видача доступу, вручну чи після оплати на сайті (дата, час, тариф).
  router.get("/purchases", requireAuth, async (req, res) => {
    const rows = await prisma.auditLog.findMany({ where: { userId: req.user.id, action: "admin.grant" }, orderBy: { createdAt: "desc" }, take: 100 });
    res.json({ purchases: rows.map((r) => {
      const kind = r.metadata && r.metadata.kind;
      const def = PLANS[kind] || {};
      return { id: r.id, kind, name: { DAY: "День", WEEK: "Тиждень", MONTH: "Місяць", YEAR: "Рік" }[kind] || def.name || kind, priceUah: r.metadata?.amountUah ?? OLD_PRICES[kind] ?? null, promo: r.metadata?.promo || null, at: r.createdAt };
    }) });
  });

  // Історія сесій: кожен запуск гри ведучим. Для «Гучних перегонів» ще й заїзди: скільки тривали і скільки було гравців.
  router.get("/sessions", requireAuth, async (req, res) => {
    const rows = await prisma.auditLog.findMany({ where: { userId: req.user.id, action: "game.room_created" }, orderBy: { createdAt: "desc" }, take: 100 });
    const finished = await prisma.auditLog.findMany({ where: { userId: req.user.id, action: "game.race_finished" }, orderBy: { createdAt: "desc" }, take: 300 });
    const races = new Map(); // id запуску -> заїзди від першого до останнього
    for (const f of finished) {
      const m = f.metadata || {};
      if (!m.room || !m.sec) continue; // записи до появи цієї статистики
      // Код кімнати з часом може повторитись, тому беремо найближчий запуск перед фінішем.
      const s = rows.find((r) => r.metadata?.room === m.room && r.metadata?.game === m.game && r.createdAt <= f.createdAt);
      if (s) races.set(s.id, [{ sec: m.sec, players: m.players || 0 }, ...(races.get(s.id) || [])]);
    }
    res.json({ sessions: rows.map((r) => {
      const m = r.metadata || {};
      return { id: r.id, game: GAME_NAMES[m.game] || m.game || "Гра", demo: Boolean(m.demo), at: r.createdAt, races: races.get(r.id) || [] };
    }) });
  });

  router.post("/change-password", requireAuth, async (req, res) => {
    const data = parse(schemas.changePassword, req, res);
    if (!data) return;
    if (!(await bcrypt.compare(data.currentPassword, req.user.passwordHash))) return res.status(400).json({ error: "Поточний пароль невірний" });
    if (data.currentPassword === data.newPassword) return res.status(400).json({ error: "Новий пароль має відрізнятися від поточного" });
    await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(data.newPassword, BCRYPT) } });
    await logins.endOthers(req.user.id, req.cookies[COOKIE_NAME]);
    try { await mailer.sendPasswordChanged(req.user.email, req.user.name || "друже"); } catch { /* лист-сповіщення не блокує зміну */ }
    res.json({ message: "Пароль змінено. На інших пристроях виконано вихід." });
  });

  // Зміна пошти: посилання на НОВУ адресу (підписаний токен на 1 год) + сповіщення на СТАРУ.
  router.post("/change-email", requireAuth, async (req, res) => {
    const data = parse(schemas.changeEmail, req, res);
    if (!data) return;
    if (!(await bcrypt.compare(data.password, req.user.passwordHash))) return res.status(400).json({ error: "Пароль невірний" });
    if (data.newEmail === req.user.email) return res.status(400).json({ error: "Це вже ваша поточна пошта" });
    const taken = await prisma.user.findUnique({ where: { email: data.newEmail } });
    if (!taken) {
      const tokenValue = jwt.sign({ sub: req.user.id, old: req.user.email, next: data.newEmail, purpose: "change-email" }, jwtSecret, { expiresIn: 3600 });
      await mailer.sendEmailChangeConfirm(data.newEmail, req.user.name || "друже", tokenValue);
      try { await mailer.sendEmailChangeNotice(req.user.email, req.user.name || "друже", data.newEmail, false); } catch { /* ignore */ }
    }
    // Однакова відповідь, чи зайнята адреса (щоб не розкривати, хто зареєстрований).
    res.json({ message: "Ми надіслали лист на нову адресу. Перейдіть за посиланням у ньому, щоб завершити зміну." });
  });

  router.post("/confirm-email-change", async (req, res) => {
    const data = parse(schemas.longToken, req, res);
    if (!data) return;
    let p;
    try { p = jwt.verify(data.token, jwtSecret); } catch { p = null; }
    if (!p || p.purpose !== "change-email") return res.status(400).json({ error: "Посилання недійсне або застаріло" });
    const user = await prisma.user.findUnique({ where: { id: p.sub } });
    if (!user || user.email !== p.old) return res.status(400).json({ error: "Посилання недійсне або вже використане" });
    if (await prisma.user.findUnique({ where: { email: p.next } })) return res.status(400).json({ error: "Ця адреса вже використовується" });
    await prisma.user.update({ where: { id: user.id }, data: { email: p.next, emailVerifiedAt: new Date() } });
    try { await mailer.sendEmailChangeNotice(p.old, user.name || "друже", p.next, true); } catch { /* ignore */ }
    res.json({ message: "Пошту змінено. Тепер входьте з новою адресою." });
  });

  router.post("/forgot-password", async (req, res) => {
    const data = parse(schemas.emailOnly, req, res);
    if (!data) return;
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (user) {
      const raw = await issueToken(user.id, "RESET_PASSWORD", RESET_TTL_MS);
      await mailer.sendPasswordReset(user.email, user.name || "друже", raw, data.plan);
    }
    res.json(genericSent);
  });

  router.post("/reset-password", async (req, res) => {
    const data = parse(schemas.reset, req, res);
    if (!data) return;
    const row = await consumeToken(data.token, "RESET_PASSWORD");
    if (!row) return res.status(400).json({ error: "Посилання недійсне або застаріло" });
    const passwordHash = await bcrypt.hash(data.password, BCRYPT);
    // A reset link proves access to the mailbox, so the email counts as verified too.
    const user = await prisma.user.update({ where: { id: row.userId }, data: { passwordHash, emailVerifiedAt: new Date() } });
    await logins.endOthers(row.userId, null);
    res.json({ message: `Пароль змінено. ${await applySignupPromo(user)}Тепер можна увійти.` });
  });

  return router;
}

module.exports = { createAuthRouter };
