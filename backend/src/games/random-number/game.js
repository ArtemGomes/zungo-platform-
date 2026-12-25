// Генератор випадкових чисел: помічник ведучого, а не гра. Гостей у кімнаті немає (noGuests), у каталозі його теж немає.
// Кімната потрібна, щоб ним можна було керувати з пульта в Telegram і щоб він переживав оновлення сайту.
// Число обирає сервер; сторінка ведучого бачить, що draw зріс, і показує анімацію.
const crypto = require("crypto");

const MAX = 9999;
const LOG = 10000;                    // стільки чисел пам'ятаємо (увесь найбільший діапазон)
const RECENT = 24;                    // стільки останніх показуємо ведучому
const LOOKS = ["rubber", "claw"];
const PALS = ["melon", "pool", "orange", "mint", "disco", "newyear"]; // самі кольори у frontend/public/games/random-number/colors.js
const HEX = /^#[0-9a-f]{6}$/i;

const int = (v) => Number.isInteger(v) && v >= 0 && v <= MAX;
const inRange = (r) => r.used.filter((n) => n >= r.min && n <= r.max);
// Скільки ще різних чисел може випасти. Рахуємо лише після змін, а не на кожну розсилку стану.
function count(r) { r.left = r.max - r.min + 1 - (r.unique ? new Set(inRange(r)).size : 0); }

function draw(r) {
  if (r.left < 1) return;
  const busy = r.unique ? new Set(inRange(r)) : new Set();
  let k = crypto.randomInt(r.left), n = r.min;
  for (; ; n++) if (!busy.has(n) && k-- === 0) break;
  r.last = n; r.draw++; r.used.push(n);
  if (r.used.length > LOG) r.used.shift();
  count(r);
}

function settings(r, s) {
  if (!s || typeof s !== "object") return;
  const min = s.min === undefined ? r.min : s.min, max = s.max === undefined ? r.max : s.max;
  if (int(min) && int(max) && min < max) { r.min = min; r.max = max; }
  if (typeof s.unique === "boolean") r.unique = s.unique;
  if (LOOKS.includes(s.look)) r.look = s.look;
  if (PALS.includes(s.pal)) { r.pal = s.pal; r.colors = null; }
  const c = s.colors;
  if (s.pal === "random" && c && HEX.test(c.bg) && Array.isArray(c.c) && c.c.length === 4 && c.c.every((x) => HEX.test(x))) { r.pal = "random"; r.colors = { bg: c.bg, c: [...c.c] }; }
  r.fresh = false; count(r);
}

module.exports = {
  id: "random-number",
  noGuests: true,
  maxPlayers: 0,
  LOOKS, PALS,

  // fresh: налаштувань ще не чіпали, тож сторінка може надіслати ті, що запам'ятала з минулого разу
  createState: () => ({ min: 1, max: 100, unique: true, look: "rubber", pal: "disco", colors: null, used: [], last: null, draw: 0, left: 100, fresh: true }),
  createPlayer: () => ({}),
  joinedInfo: () => ({}),
  onPlayerMessage() {},
  onHostMessage(r, m) {
    if (m.t === "draw") { r.fresh = false; draw(r); }
    if (m.t === "settings") settings(r, m.settings);
    if (m.t === "reset") { r.used = []; r.last = null; count(r); }
  },
  tick: () => false,
  hostState: (r) => ({ min: r.min, max: r.max, unique: r.unique, look: r.look, pal: r.pal, colors: r.colors, last: r.last, draw: r.draw, left: r.left, total: r.used.length, recent: r.used.slice(-RECENT).reverse(), fresh: r.fresh }),
  playerState: () => ({}),
};
