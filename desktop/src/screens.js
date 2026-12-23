// Працює на сторінках гри та екрана діджея. Додає у вікно ведучого кнопку «Вивести» з вибором екрана
// і клавішу V. Самі вікна переставляє main.js, звідси до нього йдуть лише натискання.
const { ipcRenderer } = require("electron");

const GUESTS = new URLSearchParams(location.search).has("show");
const DJ = location.pathname === "/dj/screen.html";
const PAGE = /^https?:$/.test(location.protocol) && (DJ || /^\/games\/[^/]+\/host\.html$/.test(location.pathname));

const CSS = `
  :host { position: fixed; left: 8px; top: 8px; z-index: 60; font: 600 13px/1.2 system-ui, sans-serif; color: #f4f1ff; }
  :host([hidden]) { display: none; }
  /* На екрані діджея ліворуч угорі вкладки налаштувань, тож кнопка стоїть у правому нижньому кутку. */
  :host(.dj) { left: auto; top: auto; right: 8px; bottom: 8px; display: flex; flex-direction: column-reverse; align-items: flex-end; }
  :host(.dj[hidden]) { display: none; }
  :host(.dj) p { margin: 0 0 6px; }
  .row { display: flex; height: 32px; width: max-content; border: 1px solid #5d5585; border-radius: 9px; background: #211d38; overflow: hidden; }
  .row.on { border-color: #2f8f6b; background: #12352a; }
  .row:focus-within { outline: 2px solid #ffc45e; outline-offset: 2px; }
  button, select { font: inherit; color: inherit; background: none; border: 0; outline: 0; margin: 0; cursor: pointer; }
  button { display: flex; align-items: center; gap: 7px; padding: 0 10px; }
  button:hover, select:hover { background: #ffffff1a; }
  button:active { background: #ffffff2b; }
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  kbd { font: inherit; font-size: 11px; padding: 1px 5px; border: 1px solid #ffffff59; border-radius: 4px; }
  select { width: 124px; padding: 0 6px; border-left: 1px solid #ffffff2e; text-overflow: ellipsis; }
  option { background: #211d38; color: #f4f1ff; }
  p { margin: 6px 0 0; width: 270px; padding: 9px 11px; border: 1px solid #5d5585; border-radius: 9px; background: #211d38; font-weight: 500; line-height: 1.45; }
  [hidden] { display: none !important; }`;
const HTML = `
  <div class="row"><button type="button"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="8.5" rx="1.2"/><path d="M5.5 14h5"/></svg><span></span><kbd>V</kbd></button>
  <select aria-label="На який екран виводити"></select></div>
  <p role="status" hidden>Другого екрана немає. Під'єднайте проєктор чи монітор. Якщо він уже під'єднаний, виберіть у налаштуваннях системи «розширити», а не «дублювати».</p>`;

const toggle = () => ipcRenderer.send("screens:toggle");
let explain = () => {};

function mount() {
  const host = document.createElement("div");
  host.classList.toggle("dj", DJ);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${CSS}</style>${HTML}`;
  const [row, button, label, select, hint] = [".row", "button", "span", "select", "p"].map((s) => root.querySelector(s));
  const page = document.createElement("style");
  page.textContent = "#fh-pill{display:none!important}"; // те саме повідомлення для звичайного браузера
  document.head.append(page);
  document.documentElement.classList.add("fh-app");
  document.body.append(host);

  let hintTimer, wakeTimer, state = { screens: [], on: false };
  explain = () => { hint.hidden = false; clearTimeout(hintTimer); hintTimer = setTimeout(() => { hint.hidden = true; }, 9000); };
  // Фокус не лишаємо на кнопці, інакше пробіл натискав би її замість наступного кроку гри.
  button.onclick = () => { button.blur(); toggle(); };
  select.onchange = () => { select.blur(); ipcRenderer.send("screens:pick", Number(select.value)); };

  // Екран діджея це одне вікно: коли воно на проєкторі, кнопку видно лише під час руху миші.
  const tidy = () => { host.hidden = DJ && state.on; };
  addEventListener("pointermove", () => { host.hidden = false; clearTimeout(wakeTimer); wakeTimer = setTimeout(tidy, 3000); });

  ipcRenderer.on("screens", (e, next) => {
    state = next;
    const many = next.screens.length > 1;
    row.classList.toggle("on", next.on);
    label.textContent = next.on ? "Прибрати" : many ? "Вивести" : "Немає другого екрана";
    select.hidden = !many;
    select.replaceChildren(...next.screens.map((s) => new Option(s.name, s.id, false, s.id === next.target)));
    select.title = select.selectedOptions[0]?.text || "";
    if (many) hint.hidden = true;
    tidy();
  });
  ipcRenderer.on("screens:none", () => explain());
  ipcRenderer.send("screens:hello");
}

if (PAGE) {
  addEventListener("keydown", (e) => {
    const at = e.composedPath()[0];
    if (e.code !== "KeyV" || e.ctrlKey || e.metaKey || e.altKey || at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) toggle();
  }, true);
  if (!GUESTS) addEventListener("DOMContentLoaded", mount);
}
