// Куди веде адреса. Від цього залежить, у якому вікні її відкрити:
//   game     — сторінка ведучого у грі: вікно керування на ноутбуці, а поруч екран для гостей;
//   dj       — екран діджея: одне вікно, одразу на проєкторі;
//   site     — решта сторінок FunHost, звичайне вікно;
//   external — чужий сайт, пошта, телефон, Telegram: відкриває система;
//   blocked  — усе інше (file:, javascript: тощо) не відкриваємо взагалі.
const GAME = [/^\/games\/[^/]+\/host\.html$/, /^\/demo\/[^/]+\/?$/];
const DJ = /^\/dj\/screen\.html$/;
const EXTERNAL = ["https:", "http:", "mailto:", "tel:", "tg:"];

function kindOf(url, origin) {
  let u;
  try { u = new URL(url); } catch { return "blocked"; }
  if (u.origin === origin) return GAME.some((re) => re.test(u.pathname)) ? "game" : DJ.test(u.pathname) ? "dj" : "site";
  return EXTERNAL.includes(u.protocol) ? "external" : "blocked";
}

// Екран для гостей: та сама сторінка гри, але без кнопок (?show=1, див. frontend/public/games/_shared/funhost-game.js).
// null, якщо у вікні ще не сторінка гри (наприклад, «немає інтернету» або перехід з /demo/…).
function showUrl(url, origin) {
  if (kindOf(url, origin) !== "game" || !url.includes("/host.html")) return null;
  const u = new URL(url), demo = u.searchParams.get("demo");
  return `${u.origin}${u.pathname}?show=1${demo ? `&demo=${encodeURIComponent(demo)}` : ""}`;
}

// Екран для гостей: будь-який, крім того, де зараз головне вікно. Якщо екран один, повертає null.
const guestDisplay = (displays, hostDisplayId) => displays.find((d) => d.id !== hostDisplayId) || null;

// Чи середина вікна справді на цьому екрані: після від'єднання проєктора вікно може лишитися «ніде».
function isOn(win, { bounds: d }) {
  const x = win.x + win.width / 2, y = win.y + win.height / 2;
  return x >= d.x && x < d.x + d.width && y >= d.y && y < d.y + d.height;
}

const nextDisplay = (displays, currentId) => displays[(displays.findIndex((d) => d.id === currentId) + 1) % displays.length];

module.exports = { kindOf, showUrl, guestDisplay, isOn, nextDisplay };
