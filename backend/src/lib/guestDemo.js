// Демо для замовника на сторінці ведучого (/p/<slug>): без акаунта, 5 хвилин на кожну гру,
// не частіше ніж раз на добу з одного браузера. Не пов'язане з одноразовим демо акаунта (access.js).
// Що вже дивились, зберігаємо в підписаному httpOnly-cookie, тож у базі нічого не з'являється.
const jwt = require("jsonwebtoken");
const { ipKeyGenerator } = require("express-rate-limit");
const { DEMO_MS } = require("./access");

const DEMO_COOKIE = "funhost_guest_demo";
const COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_PER_NETWORK = 20; // нових демо на добу з однієї мережі (IP-адреси)

function readClaims(token, jwtSecret, now = Date.now()) {
  if (!token) return {};
  try {
    const p = jwt.verify(token, jwtSecret);
    if (p.typ !== "guest-demo" || !p.games || typeof p.games !== "object") return {};
    return Object.fromEntries(Object.entries(p.games).filter(([, at]) => Number.isFinite(at) && at <= now && now - at < COOLDOWN_MS));
  } catch { return {}; }
}
// Кінець демо цієї гри (мс) або 0, якщо демо зараз не йде.
function demoUntil(token, jwtSecret, game, now = Date.now()) {
  const at = readClaims(token, jwtSecret, now)[game];
  return at && at + DEMO_MS > now ? at + DEMO_MS : 0;
}
// { token } — демо дозволено (нове або те, що ще триває); { retryAt } — на сьогодні вже використано.
function claim(token, jwtSecret, game, now = Date.now()) {
  const games = readClaims(token, jwtSecret, now);
  let fresh = false; // нове демо (а не повернення до того, що ще триває)
  if (games[game]) {
    if (games[game] + DEMO_MS <= now) return { retryAt: games[game] + COOLDOWN_MS };
  } else { games[game] = now; fresh = true; }
  return { fresh, token: jwt.sign({ typ: "guest-demo", games }, jwtSecret, { expiresIn: COOLDOWN_MS / 1000 }) };
}

// Railway записує справжню адресу відвідувача в X-Real-IP (підробити не можна: край перезаписує заголовок).
// req.ip там може виявитися спільним для всіх, а з лімітом на мережу це заблокувало б усіх одразу.
const networkKey = (req) => ipKeyGenerator((req.app.get("trust proxy") && req.get("x-real-ip")) || req.ip);

// Лічильник нових демо за мережею. Живе в пам'яті сервера: після перезапуску починається спочатку.
function createNetworkLimit(max = MAX_PER_NETWORK, windowMs = COOLDOWN_MS) {
  const used = new Map();
  return {
    take(key, now = Date.now()) {
      if (used.size > 5000) for (const [k, list] of used) if (list.every((t) => now - t >= windowMs)) used.delete(k);
      const recent = (used.get(key) || []).filter((t) => now - t < windowMs);
      if (recent.length >= max) return false;
      recent.push(now); used.set(key, recent);
      return true;
    },
  };
}

module.exports = { DEMO_COOKIE, COOLDOWN_MS, MAX_PER_NETWORK, createNetworkLimit, networkKey, demoUntil, claim };
