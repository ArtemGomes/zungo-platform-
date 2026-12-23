// Реферальні посилання: ведучий, у якого адміністратор купує рекламу, ділиться /r/<code>,
// а ми рахуємо, хто за ним зареєструвався й купив доступ.
const { slugify } = require("./hostPage");

const COOKIE_NAME = "es_ref";
const COOKIE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // скільки після переходу зараховуємо реєстрацію
const CODE_RE = /^[a-z0-9-]{1,50}$/;

const readCode = (value) => (typeof value === "string" && CODE_RE.test(value.toLowerCase()) ? value.toLowerCase() : null);

async function findActiveLink(prisma, value) {
  const code = readCode(value);
  const link = code && (await prisma.referralLink.findUnique({ where: { code } }));
  return link && link.isActive ? link : null;
}

// Кому зарахувати нову реєстрацію. Власна реєстрація партнера за своїм посиланням не рахується.
async function referralForSignup(prisma, req, email) {
  const link = await findActiveLink(prisma, req.cookies?.[COOKIE_NAME]);
  return link && link.email !== email ? link.id : null;
}

// Код для адреси з імені: olena, olena-2, …
async function freeCode(prisma, name) {
  const base = slugify(name) || "partner";
  for (let i = 1; i <= 50; i++) {
    const code = i === 1 ? base : `${base}-${i}`;
    if (!(await prisma.referralLink.findUnique({ where: { code } }))) return code;
  }
  throw new Error("Не вдалося підібрати адресу посилання");
}

// Посилання партнера. Перший вхід закріплює кабінет за акаунтом, тож зміна пошти його не забирає.
async function linkOfPartner(prisma, user) {
  const own = await prisma.referralLink.findUnique({ where: { userId: user.id } });
  if (own || !user.emailVerifiedAt) return own;
  const link = await prisma.referralLink.findUnique({ where: { email: user.email } });
  if (!link || link.userId) return null;
  const { count } = await prisma.referralLink.updateMany({ where: { id: link.id, userId: null, email: user.email }, data: { userId: user.id } });
  return count ? { ...link, userId: user.id } : null;
}

// Партнер бачить чужих людей, тому лише «Олена К.» і «ol•••@gmail.com».
function shortName(name) {
  const [first = "", last = ""] = String(name || "").trim().split(/\s+/);
  if (!first || first.includes("@")) return "Без імені";
  return last ? `${first} ${[...last][0]}.` : first;
}

function maskEmail(email) {
  const [box, domain] = String(email).split("@");
  return `${box.slice(0, box.length > 3 ? 2 : 1)}•••@${domain}`;
}

// Люди за посиланнями разом з їхніми оплатами на сайті. Повернені кошти покупкою не вважаємо.
async function listPeople(prisma, linkIds) {
  const rows = await prisma.user.findMany({
    where: { referralLinkId: { in: linkIds } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, name: true, email: true, emailVerifiedAt: true, createdAt: true, referralLinkId: true,
      payments: { where: { status: "PAID", planKind: { not: null } }, orderBy: { paidAt: "desc" }, select: { planKind: true, amountUah: true, paidAt: true } },
    },
  });
  return rows.map(({ payments, ...user }) => ({ ...user, purchases: payments.map((p) => ({ kind: p.planKind, amountUah: p.amountUah, at: p.paidAt })) }));
}

// Реєстрацією вважаємо акаунт із підтвердженою поштою, щоб вигадані адреси не накручували число.
function totals(people) {
  const signups = people.filter((p) => p.emailVerifiedAt);
  const purchases = people.flatMap((p) => p.purchases);
  return {
    signups: signups.length,
    unverified: people.length - signups.length,
    buyers: people.filter((p) => p.purchases.length).length,
    purchases: purchases.length,
    revenueUah: purchases.reduce((sum, p) => sum + p.amountUah, 0),
  };
}

module.exports = { COOKIE_NAME, COOKIE_TTL_MS, readCode, findActiveLink, referralForSignup, freeCode, linkOfPartner, shortName, maskEmail, listPeople, totals };
