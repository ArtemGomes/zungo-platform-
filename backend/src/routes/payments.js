const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");
const { createRequireAuth } = require("../middleware/requireAuth");
const { PLANS, isAdmin } = require("../lib/access");

const checkoutSchema = z.object({
  kind: z.enum(Object.keys(PLANS), { error: "Оберіть тариф" }),
  consent: z.literal(true, { error: "Підтвердьте згоду, щоб перейти до оплати" }),
  amountUah: z.number().int().optional().catch(undefined), // ціна, яку бачила людина
});

const view = (p) => ({ id: p.id, status: p.status, kind: p.planKind, amountUah: p.amountUah });

function createPaymentsRouter({ prisma, jwtSecret, admins = [], payments, adminOnly = false }) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ prisma, jwtSecret });
  const perUser = (limit) => rateLimit({ windowMs: 5 * 60 * 1000, limit, keyGenerator: (req) => req.user.id, standardHeaders: true, legacyHeaders: false,
    message: { error: "Забагато запитів. Спробуйте за кілька хвилин." } });

  router.get("/config", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ enabled: payments.enabled, adminOnly, prices: Object.fromEntries(Object.entries(PLANS).map(([kind, p]) => [kind, p.priceUah])) });
  });

  // Повідомлення про оплату від WayForPay. Якщо не відповісти «accept», воно прийде ще раз.
  router.post("/wayforpay/notice", express.json({ type: () => true, limit: "64kb" }), async (req, res) => {
    const result = payments.parseNotice(req.body);
    if (!result) return res.status(403).json({ error: "Невірний підпис" });
    await payments.apply(result);
    res.json(payments.accept(result.orderReference));
  });

  router.post("/checkout", requireAuth, perUser(20), express.json({ limit: "2kb" }), async (req, res) => {
    if (!payments.enabled || (adminOnly && !isAdmin(req.user, admins))) return res.status(503).json({ error: "Оплата на сайті зараз недоступна. Напишіть нам, і ми допоможемо." });
    if (!req.user.emailVerifiedAt) return res.status(403).json({ error: "Спершу підтвердьте електронну пошту" });
    const parsed = checkoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
    try {
      const payment = await payments.checkout(req.user, parsed.data.kind, parsed.data.amountUah);
      if (!payment) return res.status(409).json({ code: "PRICE_CHANGED", error: "Ціна змінилася. Перевірте нову суму й натисніть кнопку ще раз." });
      res.status(201).json({ id: payment.id, pageUrl: payment.pageUrl });
    } catch (e) {
      console.error("Створення оплати:", e.message);
      res.status(502).json({ error: "Платіжний сервіс зараз не відповідає. Кошти не списано, спробуйте за хвилину." });
    }
  });

  router.get("/:id", requireAuth, perUser(120), async (req, res) => {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id } });
    if (!payment || payment.userId !== req.user.id) return res.status(404).json({ error: "Оплату не знайдено" });
    res.set("Cache-Control", "no-store");
    let fresh = payment;
    try { fresh = await payments.refresh(payment); } catch (e) { console.error("Стан оплати:", e.message); }
    res.json({ payment: view(fresh) });
  });

  return router;
}

module.exports = { createPaymentsRouter };
