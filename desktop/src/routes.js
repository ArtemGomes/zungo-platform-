// Куди веде адреса. Від цього залежить, у якому вікні її відкрити:
//   stage    — екран для гостей (гра або екран діджея), окреме вікно на проєкторі;
//   site     — решта сторінок FunHost, звичайне вікно;
//   external — чужий сайт, пошта, телефон, Telegram: відкриває система;
//   blocked  — усе інше (file:, javascript: тощо) не відкриваємо взагалі.
const STAGE = [/^\/games\/[^/]+\/host\.html$/, /^\/demo\/[^/]+\/?$/, /^\/dj\/screen\.html$/];
const EXTERNAL = ["https:", "http:", "mailto:", "tel:", "tg:"];

function kindOf(url, origin) {
  let u;
  try { u = new URL(url); } catch { return "blocked"; }
  if (u.origin === origin) return STAGE.some((re) => re.test(u.pathname)) ? "stage" : "site";
  return EXTERNAL.includes(u.protocol) ? "external" : "blocked";
}

// Екран діджея сам вирішує, чи дозволений повний екран (це частина тарифу), тож його не розгортаємо.
const autoFullscreen = (url) => !new URL(url).pathname.startsWith("/dj/");

// Екран для гостей: будь-який, крім того, де зараз головне вікно. Якщо екран один, повертає null.
const guestDisplay = (displays, hostDisplayId) => displays.find((d) => d.id !== hostDisplayId) || null;

// Чи середина вікна справді на цьому екрані: після від'єднання проєктора вікно може лишитися «ніде».
function isOn(win, { bounds: d }) {
  const x = win.x + win.width / 2, y = win.y + win.height / 2;
  return x >= d.x && x < d.x + d.width && y >= d.y && y < d.y + d.height;
}

const nextDisplay = (displays, currentId) => displays[(displays.findIndex((d) => d.id === currentId) + 1) % displays.length];

module.exports = { kindOf, autoFullscreen, guestDisplay, isOn, nextDisplay };
