// Сторінка ведучого для замовника: перевірка полів і постійна адреса.
const { z } = require("zod");
const { isAdmin, hasPaidAccess } = require("./access");

const MAP = { а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "iu", я: "ia", ы: "y", э: "e", ё: "io", ъ: "" };
// Приклад для ведучих (/p/pryklad) — це сторінка адміністратора сайту: він заповнює її у своєму конструкторі.
const SAMPLE_SLUG = "pryklad";
const RESERVED = [SAMPLE_SLUG];

function slugify(name) {
  return [...String(name || "").toLowerCase()].map((c) => MAP[c] ?? c).join("")
    .replace(/['’`]/g, "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}

// Нік приймаємо в будь-якому вигляді: @nick, nick, https://t.me/nick
const nick = (hosts, re, msg) => z.string().trim().max(120).default("")
  .transform((v) => v.replace(new RegExp(`^(https?://)?(www\\.)?(${hosts})/`, "i"), "").replace(/^@/, "").replace(/[/?#].*$/, ""))
  .refine((v) => !v || re.test(v), msg);

const hostPageSchema = z.object({
  name: z.string().trim().min(2, "Вкажіть ім’я, яке побачить замовник").max(60, "Ім’я занадто довге"),
  about: z.string().trim().max(300, "Текст про себе — до 300 символів").default(""),
  phone: z.string().trim().max(24, "Некоректний телефон").default("")
    .refine((v) => !v || (/^\+?[\d\s()-]+$/.test(v) && v.replace(/\D/g, "").length >= 7 && v.replace(/\D/g, "").length <= 15), "Некоректний телефон"),
  telegram: nick("t\\.me|telegram\\.me", /^[a-z][a-z0-9_]{3,31}$/i, "Некоректний нік у Telegram"),
  instagram: nick("instagram\\.com", /^[a-z0-9._]{1,30}$/i, "Некоректний нік в Instagram"),
  hiddenGames: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(100).default([]),
});

const publicPage = (p) => ({ slug: p.slug, name: p.name, about: p.about, phone: p.phone, telegram: p.telegram, instagram: p.instagram, hiddenGames: p.hiddenGames || [] });

// Сторінка створюється один раз; за однакових імен додаємо номер: murovan, murovan-2, …
async function ensurePage(prisma, user) {
  const existing = await prisma.hostPage.findUnique({ where: { userId: user.id } });
  if (existing) return existing;
  const base = slugify(user.name) || "veduchyi";
  for (let i = 1; i <= 30; i++) {
    const slug = i === 1 ? base : i <= 20 ? `${base}-${i}` : `${base}-${Math.floor(1000 + Math.random() * 9000)}`;
    if (RESERVED.includes(slug) || (await prisma.hostPage.findUnique({ where: { slug } }))) continue;
    try {
      return await prisma.hostPage.create({ data: { userId: user.id, slug, name: (user.name || "").trim().slice(0, 60) || "Ведучий" } });
    } catch (e) {
      // Паралельний запит міг уже створити сторінку цього ж ведучого або зайняти адресу.
      const mine = await prisma.hostPage.findUnique({ where: { userId: user.id } });
      if (mine) return mine;
      if (e.code !== "P2002") throw e;
    }
  }
  throw new Error("Не вдалося підібрати адресу сторінки");
}

async function findSamplePage(prisma, admins) {
  for (const email of admins) {
    const user = await prisma.user.findUnique({ where: { email } });
    const page = user && isAdmin(user, admins) && user.status === "ACTIVE" ? await prisma.hostPage.findUnique({ where: { userId: user.id } }) : null;
    if (page) return { ...page, slug: SAMPLE_SLUG };
  }
  return null;
}

// Повертає сторінку, null (немає) або { frozen: true }: доступ ведучого закінчився. Дані при цьому лишаються
// в базі, і сторінка сама відкриється за тією ж адресою, щойно доступ з'явиться знову.
async function findPublicPage(prisma, slug, admins = []) {
  if (slug === SAMPLE_SLUG) return findSamplePage(prisma, admins);
  if (!/^[a-z0-9-]{1,60}$/.test(String(slug))) return null;
  const p = await prisma.hostPage.findUnique({ where: { slug: String(slug) }, include: { user: { select: { id: true, email: true, status: true, emailVerifiedAt: true } } } });
  if (!p || p.user?.status !== "ACTIVE") return null;
  return (await hasPaidAccess(prisma, p.user, admins)) ? p : { frozen: true };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Замінює заголовок, опис і картинку головної сторінки (frontend/index.html) на власні теги сторінки.
function replaceMeta(html, tags) {
  return html
    .replace(/[ \t]*<meta (?:name="(?:description|twitter:[^"]*)"|property="og:[^"]*")[^>]*>\r?\n?/g, "")
    .replace(/<title>[\s\S]*?<\/title>/, () => tags);
}

// Заголовок і картинка для попереднього перегляду посилання в Telegram, Viber тощо.
function withMeta(html, page, siteUrl) {
  const title = esc(`${page.name} — інтерактиви на вашому святі`);
  const desc = esc(page.about || "Гості грають зі своїх телефонів. Оберіть гру й спробуйте її наживо.");
  const base = esc(String(siteUrl || "").replace(/\/$/, ""));
  const tags = `<title>${title}</title>\n    <meta name="description" content="${desc}" />\n    <meta property="og:type" content="website" />\n    <meta property="og:title" content="${title}" />\n    <meta property="og:description" content="${desc}" />\n    <meta property="og:url" content="${base}/p/${page.slug}" />\n    <meta property="og:image" content="${base}/games/loud-races/cover.jpg" />\n    <meta name="twitter:card" content="summary_large_image" />`;
  return replaceMeta(html, tags);
}

module.exports = { slugify, hostPageSchema, publicPage, ensurePage, findPublicPage, withMeta, replaceMeta, SAMPLE_SLUG };
