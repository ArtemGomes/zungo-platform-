// Event Space для комп'ютера: сайт funhost.app в окремому вікні. Гра відкривається у вікні ведучого,
// а екран для гостей він виводить на проєктор кнопкою «Вивести» або клавішею V. Власної логіки ігор тут немає.
const path = require("path");
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, powerSaveBlocker, screen, session, shell, systemPreferences } = require("electron");
const { useOwnGames } = require("./ownGames");
const { kindOf, showUrl, guestDisplay, screenNames, isOn, nextDisplay } = require("./routes");

// Іншу адресу (наприклад, локальну копію сайту) можна задати лише під час розробки.
const SITE = new URL((!app.isPackaged && process.env.FUNHOST_URL) || "https://funhost.app").origin;
const OFFLINE = path.join(__dirname, "offline.html");
const RETRY_MS = 4000;
const isMac = process.platform === "darwin";

let main = null;
const lives = new Map(); // шлях сторінки → { win, kind, on, show }: гра чи екран діджея та, для гри, екран для гостей

const isOurs = (url) => { try { return new URL(url).origin === SITE; } catch { return false; } };

/* ---------- Вікна ---------- */

function createWindow(url, options = {}) {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 480,
    backgroundColor: "#171626", title: "Event Space", show: false,
    ...options,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, ...options.webPreferences },
  });
  win.once("ready-to-show", () => win.show());
  // Світла системна смуга прокрутки випадає з темного оформлення сайту.
  win.webContents.on("dom-ready", () => win.webContents.insertCSS("html{scrollbar-color:#8f86b8 #171626}").catch(() => {}));
  guard(win);
  keepOnline(win, url);
  // Ігри відкриваємо лише після того, як застосунок готовий віддати свої сторінки.
  if (options.webPreferences === LIVE) useOwnGames(win.webContents, SITE).catch(() => {}).then(() => { if (!win.isDestroyed()) load(win, url); });
  else load(win, url);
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

/* ---------- Гра та екран діджея ---------- */

let picked = null; // екран, який ведучий вибрав сам; доки не вибрав, визначаємо автоматично
const displayOf = (win) => screen.getDisplayMatching(win.getBounds());
const mainDisplay = () => (main ? displayOf(main) : screen.getPrimaryDisplay());
// Екран діджея сам переходить на проєктор, тому його «домівка» там, де головне вікно.
const hostDisplay = (live) => (live.kind === "game" ? displayOf(live.win) : mainDisplay());
const targetOf = (live) => guestDisplay(screen.getAllDisplays(), hostDisplay(live).id, picked);
const awayFrom = (display) => screen.getAllDisplays().find((d) => d.id !== display.id) || display;

const LIVE = {
  autoplayPolicy: "no-user-gesture-required", // звуки гри без зайвого клацання
  backgroundThrottling: false,                // гра не гальмує, коли ведучий працює в іншому вікні
  disableHtmlFullscreenWindowResize: true,    // розміром вікна керує setFull нижче
  preload: path.join(__dirname, "screens.js"), // кнопка «Вивести» та клавіша V
};

// Вікно, яке відкривають один раз на сторінку: гра (керування) або екран діджея.
function openLive(url, kind) {
  const key = new URL(url).pathname;
  const open = lives.get(key);
  if (open) {
    if (open.win.webContents.getURL() !== url) load(open.win, url);
    return focus(open.win);
  }
  const win = createWindow(url, { ...mainDisplay().workArea, autoHideMenuBar: true, webPreferences: LIVE });
  const live = { win, kind, on: false, show: null }; // on: ведучий хоче бачити це на другому екрані
  lives.set(key, live);
  const awake = powerSaveBlocker.start("prevent-display-sleep");
  win.on("closed", () => {
    lives.delete(key);
    powerSaveBlocker.stop(awake);
    if (live.show) live.show.close();
  });
  win.on("moved", () => tell(live));
  // У тому самому вікні відкрили іншу гру: гостям показуємо теж її.
  win.webContents.on("did-finish-load", () => {
    const next = live.show && showUrl(win.webContents.getURL(), SITE);
    if (next && next !== live.show.webContents.getURL()) load(live.show, next);
  });
  fullscreenButtons(win);
}

// Вивести на другий екран або прибрати звідти. Без другого екрана сторінка пояснює, що зробити.
// Якщо проєктор від'єднали, V не скасовує вивід: екран для гостей повернеться разом із проєктором.
function toggleOutput(live) {
  if (!targetOf(live)) return live.win.webContents.send("screens:none");
  live.on = !live.on;
  arrange(live);
}

// Розставляє вікна так, як просив ведучий, з огляду на те, які екрани зараз під'єднані.
function arrange(live) {
  const target = live.on ? targetOf(live) : null;
  if (live.kind === "dj") {
    const place = target || (isOn(live.win.getBounds(), hostDisplay(live)) ? null : hostDisplay(live));
    if (place && !isOn(live.win.getBounds(), place)) placeOn(live.win, place);
  } else {
    if (!target) { if (live.show) live.show.close(); }
    else if (!live.show) openShow(live, target);
    else if (!isOn(live.show.getBounds(), target)) placeOn(live.show, target);
    // Вікно ведучого не має лишитися під грою або на екрані, якого вже немає.
    if (target && isOn(live.win.getBounds(), target)) placeOn(live.win, awayFrom(target));
    else if (!isOn(live.win.getBounds(), hostDisplay(live))) placeOn(live.win, hostDisplay(live));
    if (target) focus(live.win);
  }
  tell(live);
}

// Екран для гостей: лише гра, без кнопок. Керування лишається у вікні live.win.
function openShow(live, display) {
  const url = showUrl(live.win.webContents.getURL(), SITE);
  if (!url) { live.on = false; return; }
  const win = createWindow(url, { ...display.workArea, autoHideMenuBar: true, webPreferences: LIVE });
  live.show = win;
  win.on("close", () => {
    // Якщо проєктор від'єднали, бажання ведучого лишається: екран повернеться разом із проєктором.
    if (!live.win.isDestroyed() && targetOf(live)) live.on = false;
  });
  win.on("closed", () => { live.show = null; if (!live.win.isDestroyed()) tell(live); });
  fullscreenButtons(win);
  win.webContents.on("did-finish-load", () => {
    if (!isOurs(win.webContents.getURL())) return;
    win.webContents.executeJavaScript("document.documentElement.requestFullscreen().catch(() => {})", true).catch(() => {});
    // Пробіл та інші клавіші мають і далі потрапляти до ведучого.
    if (!live.win.isDestroyed()) focus(live.win);
  });
}

// Що показати біля кнопки «Вивести»: список екранів і який із них зараз вибрано.
function tell(live) {
  const target = targetOf(live);
  live.win.webContents.send("screens", { screens: screenNames(screen.getAllDisplays()), target: target && target.id, on: live.on && Boolean(target) });
}

function pickScreen(id) {
  picked = id;
  for (const live of lives.values()) arrange(live);
}

function listenToPages() {
  const from = (e) => (e.senderFrame && isOurs(e.senderFrame.url) ? liveOf(BrowserWindow.fromWebContents(e.sender)) : null);
  ipcMain.on("screens:hello", (e) => { const live = from(e); if (live) tell(live); });
  ipcMain.on("screens:toggle", (e) => { const live = from(e); if (live) toggleOutput(live); });
  ipcMain.on("screens:pick", (e, id) => { if (from(e) && screen.getAllDisplays().some((d) => d.id === id)) pickScreen(id); });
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
const followDisplays = () => { for (const live of lives.values()) arrange(live); };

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
    // Оплату відкрив звичайний браузер, а ця сторінка лишилася: кажемо їй те саме, що після кнопки «Назад»,
    // щоб кнопка оплати знову працювала.
    if (kind === "external") win.webContents.executeJavaScript("dispatchEvent(new Event('pageshow'))").catch(() => {});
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
    const live = liveNow(), target = live && targetOf(live);
    if (target) pickScreen(nextDisplay(screen.getAllDisplays(), target.id).id);
  };
  const toggleShow = () => { const live = liveNow(); if (live) toggleOutput(live); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ label: "Event Space", submenu: [
      { role: "about", label: "Про Event Space" }, { type: "separator" },
      { role: "hide", label: "Сховати Event Space" }, { role: "hideOthers", label: "Сховати інші" }, { role: "unhide", label: "Показати всі" }, { type: "separator" },
      { role: "quit", label: "Завершити Event Space" },
    ] }] : []),
    { label: "Редагування", submenu: [
      { role: "undo", label: "Скасувати" }, { role: "redo", label: "Повторити" }, { type: "separator" },
      { role: "cut", label: "Вирізати" }, { role: "copy", label: "Копіювати" }, { role: "paste", label: "Вставити" }, { role: "selectAll", label: "Вибрати все" },
    ] },
    { label: "Перегляд", submenu: [
      { label: "Головне вікно", accelerator: "CmdOrCtrl+1", click: () => (main ? focus(main) : openMain()) },
      { label: "Назад", accelerator: "CmdOrCtrl+[", click: () => { const h = current()?.webContents.navigationHistory; if (h?.canGoBack()) h.goBack(); } },
      { role: "reload", label: "Оновити сторінку" }, { type: "separator" },
      { label: "Вивести на другий екран або прибрати", accelerator: "CmdOrCtrl+Shift+G", click: toggleShow },
      { label: "Вибрати наступний екран", accelerator: "CmdOrCtrl+Shift+M", click: moveScreen }, { type: "separator" },
      { role: "resetZoom", label: "Звичайний розмір" }, { role: "zoomIn", label: "Збільшити" }, { role: "zoomOut", label: "Зменшити" },
      ...(app.isPackaged ? [] : [{ type: "separator" }, { role: "toggleDevTools", label: "Інструменти розробника" }]),
    ] },
    { label: "Вікно", submenu: [
      { role: "minimize", label: "Згорнути" }, { role: "close", label: "Закрити вікно" },
      ...(isMac ? [] : [{ type: "separator" }, { role: "quit", label: "Вийти з Event Space" }]),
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
    listenToPages();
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
