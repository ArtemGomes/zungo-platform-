// Вхід у пульт (Telegram Mini App, сторінка /tg/): Telegram підписує дані про того, хто відкрив застосунок,
// ключем нашого бота. Перевіряємо підпис, знаходимо привʼязаний акаунт і видаємо короткий ключ лише для пульта.
// Документація: https://core.telegram.org/bots/webapps (Validating data received via the Mini App).
const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const INIT_MAX_AGE_SEC = 24 * 3600;
const TOKEN_TTL = "12h";

// Повертає { id } користувача Telegram або null, якщо підпис чужий, зіпсований чи застарілий.
function verifyInitData(initData, botToken, now = Date.now()) {
  if (!botToken || typeof initData !== "string" || !initData || initData.length > 8192) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") || "";
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete("hash");
  const check = [...params].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const mine = crypto.createHmac("sha256", secret).update(check).digest();
  if (!crypto.timingSafeEqual(mine, Buffer.from(hash, "hex"))) return null;
  const age = now / 1000 - Number(params.get("auth_date"));
  if (!(age > -300 && age < INIT_MAX_AGE_SEC)) return null;
  try {
    const user = JSON.parse(params.get("user"));
    return user && Number.isSafeInteger(user.id) ? { id: String(user.id) } : null;
  } catch { return null; }
}

// У ключі немає поля sub, тому він не підходить для входу на сайт: лише для керування своїми кімнатами.
const signPult = (user, jwtSecret) => jwt.sign({ pult: user.id, tg: user.telegramChatId }, jwtSecret, { expiresIn: TOKEN_TTL });

// Чий це пульт: користувач або null. Відвʼязаний Telegram або заблокований акаунт одразу втрачає доступ.
function createPultUser({ prisma, jwtSecret }) {
  return async function pultUser(token) {
    let p;
    try { p = jwt.verify(String(token || ""), jwtSecret); } catch { return null; }
    if (typeof p.pult !== "string" || typeof p.tg !== "string") return null;
    const user = await prisma.user.findUnique({ where: { id: p.pult } });
    return user && user.status === "ACTIVE" && user.telegramChatId === p.tg ? user : null;
  };
}
// Для вебсокета гри потрібен лише id.
function createRemoteUser(deps) {
  const pultUser = createPultUser(deps);
  return async (token) => (await pultUser(token))?.id ?? null;
}

// Адреса пульта для кнопок бота. Telegram відкриває застосунки лише за https, тож локально кнопки немає.
function pultUrl(frontendUrl, room, query = room ? `?room=${room}` : "") {
  const base = String(frontendUrl || "").replace(/\/$/, "");
  return base.startsWith("https://") ? `${base}/tg/index.html${query}` : null;
}

module.exports = { verifyInitData, signPult, createPultUser, createRemoteUser, pultUrl };
