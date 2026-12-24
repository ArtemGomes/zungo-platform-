// Активні входи в акаунт: кожен вхід на сайт — окремий рядок у таблиці Device.
// У базі лежить лише хеш cookie, назва браузера й час останнього запиту: без IP-адрес і місця.
const { hashToken } = require("./tokens");

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // стільки живе cookie входу
const TOUCH_MS = 60 * 1000; // час останнього запиту пишемо в базу не частіше
const SEEN_MAX = 10_000;
const MAX_DEVICES = 2; // на стількох пристроях можна бути в акаунті одночасно

// «Chrome, Windows» з рядка User-Agent. Порядок важливий: Edge та Opera теж називають себе Chrome.
function deviceName(userAgent) {
  const ua = String(userAgent || "");
  const find = (list) => list.find(([, re]) => re.test(ua))?.[0];
  const browser = find([["Застосунок Event Space", /Electron\//], ["Edge", /Edg(e|A|iOS)?\//], ["Opera", /OPR\//], ["Samsung Internet", /SamsungBrowser\//],
    ["Firefox", /Firefox\/|FxiOS\//], ["Chrome", /Chrome\/|CriOS\//], ["Safari", /Safari\//]]);
  const os = find([["iPhone", /iPhone/], ["iPad", /iPad/], ["Android", /Android/], ["Windows", /Windows/], ["Mac", /Macintosh/], ["Linux", /Linux|CrOS/]]);
  return [browser, os].filter(Boolean).join(", ") || "Невідомий пристрій";
}

const activeWhere = (now) => ({ status: "ACTIVE", createdAt: { gt: new Date(now.getTime() - SESSION_TTL_MS) } });

function createLogins({ prisma }) {
  const seen = new Map(); // хеш cookie -> коли востаннє записали в базу

  // Запит із чинним cookie. Входи, зроблені до появи цього обліку, теж потрапляють у список: з першого ж запиту.
  // Облік не має заважати роботі сайту, тому помилки бази лише пишемо в журнал.
  async function touch({ token, userId, issuedAt, userAgent }) {
    const tokenHash = hashToken(token);
    const now = Date.now();
    if (now - (seen.get(tokenHash) || 0) < TOUCH_MS) return;
    if (seen.size >= SEEN_MAX) seen.clear();
    seen.set(tokenHash, now);
    const data = { name: deviceName(userAgent), lastSeenAt: new Date(now) };
    try {
      await prisma.device.upsert({
        where: { tokenHash }, update: data,
        create: { ...data, tokenHash, userId, createdAt: new Date(issuedAt ? issuedAt * 1000 : now) },
      });
    } catch (e) {
      // P2002: сторінка надіслала кілька перших запитів одразу, рядок уже створив інший із них.
      if (e.code !== "P2002") console.error("logins", e.message);
    }
  }

  // Вийшли з акаунта або увійшли знову в тому самому браузері.
  async function end(token) {
    if (!token) return;
    try {
      await prisma.device.updateMany({ where: { tokenHash: hashToken(token), status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
    } catch (e) { console.error("logins", e.message); }
  }

  // Чи не вивели цей вхід з акаунта. Невідомий cookie (вхід до появи обліку) чинний: touch запише його з цього ж запиту.
  async function isActive(token) {
    try {
      const row = await prisma.device.findUnique({ where: { tokenHash: hashToken(token) } });
      return !row || row.status === "ACTIVE";
    } catch (e) { console.error("logins", e.message); return true; }
  }

  // Активні входи на інших пристроях, без цього браузера.
  async function others(userId, token) {
    const own = token ? hashToken(token) : null;
    const rows = await prisma.device.findMany({ where: { userId, ...activeWhere(new Date()) }, orderBy: { lastSeenAt: "desc" } });
    return rows.filter((d) => d.tokenHash !== own);
  }

  // Вивести з акаунта один пристрій. userId не дає зачепити чужий вхід.
  async function endDevice(userId, id) {
    await prisma.device.updateMany({ where: { id, userId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
  }

  // Змінили пароль: усі входи, крім цього браузера, більше не чинні.
  async function endOthers(userId, token) {
    for (const d of await others(userId, token)) await endDevice(userId, d.id);
  }

  return { touch, end, isActive, others, endDevice, endOthers };
}

// Скільки активних входів у кожного з акаунтів: Map(userId -> число).
async function countLogins(prisma, userIds, now = new Date()) {
  const rows = await prisma.device.groupBy({ by: ["userId"], where: { userId: { in: userIds }, ...activeWhere(now) }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.userId, r._count._all]));
}

async function listLogins(prisma, userId, now = new Date()) {
  const rows = await prisma.device.findMany({ where: { userId, ...activeWhere(now) }, orderBy: { lastSeenAt: "desc" } });
  return rows.map((d) => ({ id: d.id, name: d.name, since: d.createdAt, lastSeenAt: d.lastSeenAt }));
}

module.exports = { MAX_DEVICES, SESSION_TTL_MS, createLogins, countLogins, listLogins, deviceName };
