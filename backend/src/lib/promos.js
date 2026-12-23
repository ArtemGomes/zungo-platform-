// Промокоди: безкоштовний доступ за тарифом або знижка на одну оплату на сайті.
// Один акаунт може активувати кожен код лише раз.
const crypto = require("crypto");
const { PLANS, grant } = require("./access");

const PLAN_NAMES = { DAY: "День", WEEK: "Тиждень", MONTH: "Місяць" };
const CODE_RE = /^[A-Z0-9-]{3,30}$/;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // без схожих 0 і O, 1 і I

// Код часто переписують з українською розкладкою: літери, схожі на латинські, вважаємо латинськими.
const LOOKALIKES = { А: "A", В: "B", С: "C", Е: "E", Н: "H", І: "I", К: "K", М: "M", О: "O", Р: "P", Т: "T", Х: "X", У: "Y" };

function normalizeCode(value) {
  const code = String(value ?? "").toUpperCase().replace(/\s+/g, "").replace(/[–—]/g, "-").replace(/[А-ЯІ]/g, (ch) => LOOKALIKES[ch] || ch);
  return CODE_RE.test(code) ? code : null;
}

const randomCode = () => Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");

const kyivDay = (date) => date.toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });
const kyivDate = (date) => date.toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Kyiv" });

// Останню мить дня за Києвом («2027-01-10» → 23:59:59.999): узимку там UTC+2, улітку UTC+3.
function endOfKyivDay(day) {
  return ["+02:00", "+03:00"].map((zone) => new Date(`${day}T23:59:59.999${zone}`))
    .find((t) => !Number.isNaN(t.getTime()) && kyivDay(t) === day && kyivDay(new Date(t.getTime() + 1)) !== day) || null;
}

async function problemOf(prisma, promo, now) {
  if (!promo) return "Такого промокоду немає";
  if (!promo.isActive) return "Цей промокод вимкнено";
  if (promo.expiresAt && promo.expiresAt <= now) return "Строк дії цього промокоду закінчився";
  if (promo.maxUses !== null && (await prisma.promoRedemption.count({ where: { promoId: promo.id } })) >= promo.maxUses) return "Цей промокод уже використали максимальну кількість разів";
  return null;
}

// Перевірка без активації: { promo } або { error }.
async function findUsable(prisma, value, now = new Date()) {
  const code = normalizeCode(value);
  const promo = code ? await prisma.promoCode.findUnique({ where: { code } }) : null;
  const error = await problemOf(prisma, promo, now);
  return error ? { error } : { promo };
}

function successText(promo, sub) {
  if (promo.kind === "DISCOUNT") return `Промокод ${promo.code} активовано: знижка ${promo.percent}% на наступну оплату на сайті${promo.expiresAt ? `, діє до ${kyivDate(promo.expiresAt)} включно` : ""}.`;
  const when = promo.planKind === "DAY" ? "24 години почнуться, коли ви вперше запустите гру" : `доступ діє до ${kyivDate(sub.endsAt)}`;
  return `Промокод ${promo.code} активовано: тариф «${PLAN_NAMES[promo.planKind]}» безкоштовно, ${when}.`;
}

// Активує код: { message } або { error }. Рядок коду блокуємо, щоб одночасні активації не перевищили ліміт.
async function redeem(prisma, user, value, now = new Date()) {
  const code = normalizeCode(value);
  const known = code && (await prisma.promoCode.findUnique({ where: { code } }));
  if (!known) return { error: "Такого промокоду немає" };
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PromoCode" WHERE id = ${known.id} FOR UPDATE`;
    if (await tx.promoRedemption.findUnique({ where: { promoId_userId: { promoId: known.id, userId: user.id } } })) return { error: "Ви вже активували цей промокод" };
    const { promo, error } = await findUsable(tx, code, now);
    if (error) return { error };
    let sub = null;
    if (promo.kind === "ACCESS") {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`; // як в оплаті: періоди доступу не мають накластися
      sub = await grant(tx, { userId: user.id, kind: promo.planKind, by: "Промокод", promo: promo.code }, now);
    }
    await tx.promoRedemption.create({ data: { promoId: promo.id, userId: user.id, usedAt: sub ? now : null } });
    return { message: successText(promo, sub) };
  });
}

// Найбільша знижка, яку людина активувала й ще не витратила. Вимкнений або прострочений код знижки вже не дає.
async function bestDiscount(prisma, userId, now = new Date()) {
  const rows = await prisma.promoRedemption.findMany({
    where: { userId, usedAt: null, promo: { kind: "DISCOUNT", isActive: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } },
    include: { promo: true },
  });
  return rows.reduce((best, r) => (!best || r.promo.percent > best.promo.percent ? r : best), null);
}

// Ціна в цілих гривнях.
const discountedPrice = (priceUah, percent) => Math.max(1, Math.round((priceUah * (100 - percent)) / 100));

function discountView(redemption) {
  if (!redemption) return null;
  const { code, percent, expiresAt } = redemption.promo;
  return { code, percent, until: expiresAt, prices: Object.fromEntries(Object.entries(PLANS).map(([kind, p]) => [kind, discountedPrice(p.priceUah, percent)])) };
}

module.exports = { normalizeCode, randomCode, endOfKyivDay, kyivDay, findUsable, redeem, bestDiscount, discountedPrice, discountView };
