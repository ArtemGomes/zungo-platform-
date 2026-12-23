// FunHost для комп'ютера: сайт funhost.app в окремому вікні. Гра відкривається двома вікнами:
// керування на ноутбуці й екран для гостей на проєкторі. Власної логіки ігор тут немає.
const path = require("path");
const { app, BrowserWindow, Menu, dialog, nativeTheme, net, powerSaveBlocker, screen, session, shell, systemPreferences } = require("electron");
const { kindOf, showUrl, guestDisplay, isOn, nextDisplay } = require("./routes");

// Іншу адресу (наприклад, локальну копію сайту) можна задати лише під час розробки.
const SITE = new URL((!app.isPackaged && process.env.FUNHOST_URL) || "https://funhost.app").origin;
const OFFLINE = path.join(__dirname, "offline.html");
const RETRY_MS = 4000;
const isMac = process.platform === "darwin";

let main = null;
const lives = new Map(); // шлях сторінки → { win, kind, show }: гра чи екран діджея та, для гри, екран для гостей

const isOurs = (url) => { try { return new URL(url).origin === SITE; } catch { return false; } };

/* ---------- Вікна ---------- */

function createWindow(url, options = {}) {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 480,
    backgroundColor: "#171626", title: "FunHost", show: false,
    ...options,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, ...options.webPreferences },
  });
  win.once("ready-to-show", () => win.show());
  // Світла системна смуга прокрутки випадає з темного оформлення сайту.
  win.webContents.on("dom-ready", () => win.webContents.insertCSS("html{scrollbar-color:#8f86b8 #171626}").catch(() => {}));
  guard(win);
  keepOnline(win, url);
  load(win, url);
  return win;
}

// ERR_ABORTED та обриви завантаження обробляє keepOnline.
const load = (win, url) => win.loadURL(url).catch(() => {});

function openMain(url = SITE + "/") {
  if (!main) {
    main = createWindow(url);
    main.on("closed", () => { main = null; });
    return;
  }
  // «На головну» з екрана гри повертає туди, де ведучий був, а не перезавантажує сторінку.
  const target = new URL(url), now = new URL(main.webContents.getURL() || SITE);
  if (target.hash || target.pathname !== now.pathname) load(main, url);
  focus(main);
}

function focus(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

const hostDisplay = () => (main ? screen.getDisplayMatching(main.getBounds()) : screen.getPrimaryDisplay());
const projector = () => guestDisplay(screen.getAllDisplays(), hostDisplay().id);

const LIVE = {
  autoplayPolicy: "no-user-gesture-required", // звуки гри без зайвого клацання
  backgroundThrottling: false,                // гра не гальмує, коли ведучий працює в іншому вікні
  disableHtmlFullscreenWindowResize: true,    // розміром вікна керує setFull нижче
};

// Вікно, яке відкривають один раз на сторінку: гра (керування) або екран діджея.
function openLive(url, kind) {
  const key = new URL(url).pathname;
  const open = lives.get(key);
  if (open) {
    if (open.win.webContents.getURL() !== url) load(open.win, url);
    return focus(open.win);
  }
  const area = ((kind === "dj" && projector()) || hostDisplay()).workArea;
  const win = createWindow(url, { ...area, autoHideMenuBar: true, webPreferences: LIVE });
  const live = { win, kind, show: null };
  lives.set(key, live);
  const awake = powerSaveBlocker.start("prevent-display-sleep");
  win.on("closed", () => {
    lives.delete(key);
    powerSaveBlocker.stop(awake);
    if (live.show) live.show.close();
  });
  fullscreenButtons(win);
  if (kind === "game") win.webContents.on("did-finish-load", () => { if (projector()) openShow(live); });
}

// Екран для гостей на проєкторі: лише гра, без кнопок. Керування лишається у вікні live.win.
function openShow(live, display = projector() || hostDisplay()) {
  const url = showUrl(live.win.webContents.getURL(), SITE);
  if (!url || live.show) return;
  const win = createWindow(url, { ...display.workArea, autoHideMenuBar: true, webPreferences: LIVE });
  live.show = win;
  win.on("closed", () => { live.show = null; });
  fullscreenButtons(win);
  win.webContents.on("did-finish-load", () => {
    if (!isOurs(win.webContents.getURL())) return;
    if (projector()) win.webContents.executeJavaScript("document.documentElement.requestFullscreen().catch(() => {})", true).catch(() => {});
    // Пробіл та інші клавіші мають і далі потрапляти до ведучого.
    if (!live.win.isDestroyed()) focus(live.win);
  });
}

// Кнопка «На весь екран» на сторінці, клавіша F та Esc працюють як у браузері.
function fullscreenButtons(win) {
  win.webContents.on("enter-html-full-screen", () => setFull(win, true));
  win.webContents.on("leave-html-full-screen", () => setFull(win, false));
}

// На Mac «простий» повний екран не гасить другий монітор, коли в системі вимкнено окремі простори для екранів.
const setFull = (win, on) => (isMac ? win.setSimpleFullScreen(on) : win.setFullScreen(on));
const isFull = (win) => (isMac ? win.isSimpleFullScreen() : win.isFullScreen());

function placeOn(win, display) {
  const full = isFull(win);
  if (full) setFull(win, false);
  if (win.isMaximized()) win.unmaximize();
  win.setBounds(display.workArea);
  if (full) setFull(win, true);
}

// Проєктор під'єднали або від'єднали посеред вечора.
function followDisplays() {
  const target = projector();
  for (const live of lives.values()) {
    // Єдиний екран: гостям показувати ніде, а звук і гра повертаються у вікно ведучого.
    if (live.show && !target) live.show.close();
    else if (live.show && !isOn(live.show.getBounds(), target)) placeOn(live.show, target);
    else if (live.kind === "game" && !live.show && target) openShow(live, target);
    const home = (live.kind === "dj" && target) || hostDisplay();
    if (live.kind === "dj" ? !isOn(live.win.getBounds(), home) : target === null && !isOn(live.win.getBounds(), home)) placeOn(live.win, home);
  }
}

/* ---------- Посилання ---------- */

const liveOf = (win) => [...lives.values()].find((l) => l.win === win || l.show === win);

function route(url, from) {
  const kind = kindOf(url, SITE);
  if (kind === "game" || kind === "dj") openLive(url, kind);
  else if (kind === "external") shell.openExternal(url);
  else if (kind === "site" && from && liveOf(from)) {
    openMain(url);
    from.close();
  } else if (kind === "site") createWindow(url);
}

function guard(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    // Нова вкладка з екрана гри не має його закривати, тому джерело не передаємо.
    route(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => {
    const kind = kindOf(e.url, SITE), live = liveOf(win);
    if (live ? kind === live.kind : kind === "site") return; // звичайний перехід у тому самому вікні
    e.preventDefault();
    route(e.url, win);
  });
  // Сторінка просить не закривати її через незбережені зміни (таймінг).
  win.webContents.on("will-prevent-unload", (e) => {
    const leave = dialog.showMessageBoxSync(win, {
      type: "question", buttons: ["Залишитися", "Вийти без збереження"], defaultId: 0, cancelId: 0,
      message: "Є незбережені зміни", detail: "Якщо вийти зараз, вони зникнуть.",
    });
    if (leave === 1) e.preventDefault();
  });
}

/* ---------- Немає зв'язку ---------- */

function keepOnline(win, firstUrl) {
  let wanted = firstUrl, timer = null;
  const wc = win.webContents;
  const stop = () => { clearInterval(timer); timer = null; };
  const showOffline = (url, why) => {
    wanted = url;
    win.loadFile(OFFLINE, { query: { url, why } }).catch(() => {});
    if (!timer) timer = setInterval(async () => {
      try { if ((await net.fetch(`${SITE}/api/health`, { cache: "no-store" })).ok) { stop(); load(win, wanted); } } catch { /* ще немає зв'язку */ }
    }, RETRY_MS);
  };
  wc.on("did-fail-load", (e, code, text, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && isOurs(url)) showOffline(url, "offline"); // -3: перехід перервали навмисно
  });
  wc.on("did-navigate", (e, url, status) => {
    if (!isOurs(url)) return;
    if (status >= 500) showOffline(url, "server"); else stop();
  });
  wc.on("render-process-gone", (e, { reason }) => { if (reason !== "clean-exit") load(win, wc.getURL() || wanted); });
  win.on("closed", stop);
}

/* ---------- Дозволи та звук ---------- */

function setupSession() {
  const ses = session.defaultSession;
  const allowed = ["fullscreen", "screen-wake-lock", "clipboard-sanitized-write", "display-capture"];
  ses.setPermissionCheckHandler((wc, permission, origin) => isOurs(origin) && (permission === "media" || allowed.includes(permission)));
  ses.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (!isOurs(details.requestingUrl || wc.getURL())) return done(false);
    if (permission !== "media") return done(allowed.includes(permission));
    if (details.mediaTypes?.includes("video")) return done(false); // камера потрібна гостям у телефоні, а не ведучому
    done(isMac ? await systemPreferences.askForMediaAccess("microphone") : true);
  });
  // «Звук комп'ютера» на екрані діджея. Сторінці потрібен лише звук, тому замість знімка всього
  // екрана віддаємо картинку її ж власного вікна.
  ses.setDisplayMediaRequestHandler((request, done) => {
    if (!isOurs(request.securityOrigin) || !request.frame) return done({});
    done({ video: request.frame, ...(request.audioRequested && { audio: "loopback" }) });
  });
}

/* ---------- Меню ---------- */

function setupMenu() {
  const current = () => BrowserWindow.getFocusedWindow();
  const liveNow = () => liveOf(current()) || [...lives.values()].pop();
  const moveScreen = () => {
    const live = liveNow(), win = live && (live.show || live.win);
    if (win) placeOn(win, nextDisplay(screen.getAllDisplays(), screen.getDisplayMatching(win.getBounds()).id));
  };
  const toggleShow = () => {
    const live = liveNow();
    if (!live || live.kind !== "game") return;
    if (live.show) live.show.close(); else openShow(live);
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ label: "FunHost", submenu: [
      { role: "about", label: "Про FunHost" }, { type: "separator" },
      { role: "hide", label: "Сховати FunHost" }, { role: "hideOthers", label: "Сховати інші" }, { role: "unhide", label: "Показати всі" }, { type: "separator" },
      { role: "quit", label: "Завершити FunHost" },
    ] }] : []),
    { label: "Редагування", submenu: [
      { role: "undo", label: "Скасувати" }, { role: "redo", label: "Повторити" }, { type: "separator" },
      { role: "cut", label: "Вирізати" }, { role: "copy", label: "Копіювати" }, { role: "paste", label: "Вставити" }, { role: "selectAll", label: "Вибрати все" },
    ] },
    { label: "Перегляд", submenu: [
      { label: "Головне вікно", accelerator: "CmdOrCtrl+1", click: () => (main ? focus(main) : openMain()) },
      { label: "Назад", accelerator: "CmdOrCtrl+[", click: () => { const h = current()?.webContents.navigationHistory; if (h?.canGoBack()) h.goBack(); } },
      { role: "reload", label: "Оновити сторінку" }, { type: "separator" },
      { label: "Відкрити або закрити екран для гостей", accelerator: "CmdOrCtrl+Shift+G", click: toggleShow },
      { label: "Перенести екран для гостей на інший монітор", accelerator: "CmdOrCtrl+Shift+M", click: moveScreen }, { type: "separator" },
      { role: "resetZoom", label: "Звичайний розмір" }, { role: "zoomIn", label: "Збільшити" }, { role: "zoomOut", label: "Зменшити" },
      ...(app.isPackaged ? [] : [{ type: "separator" }, { role: "toggleDevTools", label: "Інструменти розробника" }]),
    ] },
    { label: "Вікно", submenu: [
      { role: "minimize", label: "Згорнути" }, { role: "close", label: "Закрити вікно" },
      ...(isMac ? [] : [{ type: "separator" }, { role: "quit", label: "Вийти з FunHost" }]),
    ] },
  ]));
}

/* ---------- Запуск ---------- */

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => (main ? focus(main) : openMain()));
  app.whenReady().then(() => {
    nativeTheme.themeSource = "dark"; // рамка вікна в тон сайту
    setupSession();
    setupMenu();
    openMain();
    // Системі потрібна мить, щоб розставити екрани.
    let moved;
    const later = () => { clearTimeout(moved); moved = setTimeout(followDisplays, 1000); };
    screen.on("display-added", later);
    screen.on("display-removed", later);
    app.on("activate", () => { if (!main) openMain(); });
  });
  app.on("window-all-closed", () => { if (!isMac) app.quit(); });
}
