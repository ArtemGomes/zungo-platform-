// Куди веде адреса. Від цього залежить, у якому вікні її відкрити:
//   game     — сторінка ведучого у грі: сцена в пульті;
//   dj       — екран діджея: теж сцена в пульті;
//   site     — решта сторінок Event Space, вікно кабінету;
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

// Файл гри, який у беті застосунок бере в себе замість сайту (див. ownFiles.js), або null.
function ownGameFile(url, origin) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const m = u.origin === origin && /^\/games\/([a-z0-9-]+\/host\.html|_shared\/funhost-game\.js|catch-moment\/repeat-host\.js|random-number\/claw\.js)$/.exec(u.pathname);
  return m ? m[1] : null;
}

// Файли самого застосунку: /_app/… (див. ownFiles.js). Лише перелічене, жодних довільних шляхів.
const FROM_SITE = { "games.js": "tg/games.js", "panel.css": "tg/pult.css", "defaults.js": "games/catch-moment/defaults.js" };
function appFile(url, origin) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const name = u.origin === origin && u.pathname.startsWith("/_app/") ? u.pathname.slice(6) : "";
  if (Object.hasOwn(FROM_SITE, name)) return { from: "site", path: FROM_SITE[name] };
  if (name === "cover/random-number") return { from: "site", path: "games/random-number/claw.jpg" }; // помічник ведучого, окремої обкладинки немає
  if (/^cover\/[a-z0-9-]+$/.test(name)) return { from: "site", path: `games/${name.slice(6)}/cover.jpg` };
  if (/^fonts\/[a-z0-9-]+\.woff2$/.test(name)) return { from: "app", path: name };
  if (/^[a-z]+\.(html|js|css)$/.test(name)) return { from: "app", path: `pult/${name}` };
  return null;
}

// Яка це сцена пульта: назва гри з адреси (/games/<гра>/host.html, /demo/<гра>) або «dj».
function sceneOf(url, origin) {
  const kind = kindOf(url, origin);
  if (kind === "dj") return "dj";
  return kind === "game" ? new URL(url).pathname.split("/")[2] : null;
}

// Куди виводити: екран, який вибрав ведучий, поки він під'єднаний, інакше визначаємо самі. Спершу шукаємо зовнішній
// екран, де немає вікна ведучого, потім будь-який зовнішній (вікно ведучого звідти перейде). Якщо екран один, null.
function guestDisplay(displays, hostDisplayId, pickedId) {
  if (displays.length < 2) return null;
  const other = displays.filter((d) => d.id !== hostDisplayId);
  return displays.find((d) => d.id === pickedId) || other.find((d) => !d.internal) || displays.find((d) => !d.internal) || other[0];
}

// Назви для списку. Система не завжди знає назву монітора, а два однакові треба якось розрізнити.
const screenNames = (displays) => displays.map((d, i) => {
  const name = d.internal ? "Екран ноутбука" : d.label || `Екран ${i + 1}`;
  const same = displays.filter((x) => !x.internal && x.label === d.label).length > 1;
  return { id: d.id, name: !d.internal && d.label && same ? `${name} (${i + 1})` : name };
});

// Чи середина вікна справді на цьому екрані: після від'єднання проєктора вікно може лишитися «ніде».
function isOn(win, { bounds: d }) {
  const x = win.x + win.width / 2, y = win.y + win.height / 2;
  return x >= d.x && x < d.x + d.width && y >= d.y && y < d.y + d.height;
}

const nextDisplay = (displays, currentId) => displays[(displays.findIndex((d) => d.id === currentId) + 1) % displays.length];

module.exports = { kindOf, showUrl, sceneOf, ownGameFile, appFile, guestDisplay, screenNames, isOn, nextDisplay };
