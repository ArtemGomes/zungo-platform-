// Event Space для комп'ютера. Головне вікно це пульт ведучого (src/pult): сцени, «Готую», «На екрані» та керування грою.
// На проєктор іде окреме вікно без кнопок. Кабінет (акаунт, клієнти, таймінг) це сайт funhost.app у своєму вікні.
// Власної логіки ігор тут немає: пульт відкриває ті самі сторінки сайту.
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, powerSaveBlocker, screen, session, shell, systemPreferences, webContents } = require("electron");
const { useOwnFiles } = require("./ownFiles");
const { kindOf, showUrl, sceneOf, guestDisplay, screenNames, isOn, nextDisplay } = require("./routes");

// Іншу адресу (наприклад, локальну копію сайту) можна задати лише під час розробки.
const SITE = new URL((!app.isPackaged && process.env.FUNHOST_URL) || "https://funhost.app").origin;
const OFFLINE = path.join(__dirname, "offline.html");
const RETRY_MS = 4000;
const BAR = 46; // висота верхньої смуги пульта
const isMac = process.platform === "darwin";
const isOurs = (url) => { try { return new URL(url).origin === SITE; } catch { return false; } };

let pult = null;  // пульт ведучого
let site = null;  // кабінет
let output = null; // вікно на проєкторі

/* ---------- Вікна ---------- */

function createWindow(options = {}) {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 480,
    backgroundColor: "#171626", title: "Event Space", show: false,
    ...options,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, ...options.webPreferences },
  });
  win.once("ready-to-show", () => win.show());
  return win;
}

// ERR_ABORTED та обриви завантаження обробляє keepOnline.
const load = (wc, url) => wc.loadURL(url).catch(() => {});

function focus(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function openSite(url = SITE + "/") {
  if (site) {
    const target = new URL(url), now = new URL(site.webContents.getURL() || SITE);
    if (target.hash || target.pathname !== now.pathname) load(site.webContents, url);
    return focus(site);
  }
  site = siteWindow(url);
  site.on("closed", () => { site = null; tellPult("signin"); }); // могли увійти або вийти з акаунта
}

function siteWindow(url) {
  const win = createWindow();
  // Світла системна смуга прокрутки випадає з темного оформлення сайту.
  win.webContents.on("dom-ready", () => win.webContents.insertCSS("html{scrollbar-color:#8f86b8 #171626}").catch(() => {}));
  guard(win.webContents);
  keepOnline(win.webContents, url);
  win.on("focus", () => tellPult("signin"));
  win.on("blur", () => tellPult("signin"));
  load(win.webContents, url);
  return win;
}

// Сторінки самого застосунку: пульт і вікно для проєктора. Усередині них <webview> зі сторінками ігор.
const APP_PAGE = {
  preload: path.join(__dirname, "bridge.js"),
  webviewTag: true,
  backgroundThrottling: false,               // гра не гальмує, коли ведучий працює в іншому вікні
  autoplayPolicy: "no-user-gesture-required", // звуки гри без зайвого клацання
};

function appWindow(page, options) {
  const win = createWindow({ ...options, webPreferences: APP_PAGE });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { route(url); return { action: "deny" }; });
  wc.on("will-navigate", (e) => e.preventDefault());
  wc.on("will-attach-webview", (e, prefs, params) => {
    delete prefs.preload;
    Object.assign(prefs, { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" });
    if (params.src !== "about:blank") e.preventDefault(); // справжню адресу ставить openWeb нижче
  });
  wc.on("render-process-gone", (e, { reason }) => { if (reason !== "clean-exit") wc.reload(); });
  useOwnFiles(wc, SITE).then(() => { if (!win.isDestroyed()) load(wc, `${SITE}/_app/${page}.html`); });
  return win;
}

function openPult() {
  if (pult) return focus(pult);
  const { width, height } = screen.getPrimaryDisplay().workArea;
  pult = appWindow("pult", {
    width: Math.min(1440, width), height: Math.min(900, height), minWidth: 1100, minHeight: 700, backgroundColor: "#121119",
    ...(isMac ? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 16, y: 16 } } : {}),
    ...(process.platform === "win32" ? { titleBarStyle: "hidden", titleBarOverlay: { color: "#1d1b28", symbolColor: "#ece9f6", height: BAR } } : {}),
    autoHideMenuBar: true,
  });
  const awake = powerSaveBlocker.start("prevent-display-sleep");
  pult.on("close", (e) => {
    if (!show.live || quitting) return;
    const stay = dialog.showMessageBoxSync(pult, { type: "question", buttons: ["Залишитися", "Закрити пульт"], defaultId: 0, cancelId: 0, message: "Закрити пульт?", detail: "Гра зупиниться, а з екрана для гостей усе зникне." }) === 0;
    if (stay) e.preventDefault();
  });
  pult.on("closed", () => { pult = null; pultReady = false; powerSaveBlocker.stop(awake); show = { live: null }; if (output) output.close(); });
  pult.on("moved", tellScreens);
}

const tellPult = (channel, data) => { if (pult) pult.webContents.send(channel, data); };

/* ---------- Екран для гостей ---------- */

let show = { live: null }; // що пульт просить показувати: { live, want: [{ id, url }], black, ms, mute, splash }
let wanted = true;         // ведучий не прибирав картинку з проєктора
let picked = null;         // екран, який ведучий вибрав сам; доки не вибрав, визначаємо автоматично
const displayOf = (win) => screen.getDisplayMatching(win.getBounds());
const target = () => (pult ? guestDisplay(screen.getAllDisplays(), displayOf(pult).id, picked) : null);

// Відкриває, переставляє або прибирає вікно на проєкторі з огляду на те, які екрани зараз під'єднані.
function arrange() {
  if (!pult) return;
  const to = target(), on = wanted && show.live && to;
  if (!on) { if (output) output.close(); }
  else {
    // Пульт не має лишитися під картинкою для гостей.
    if (isOn(pult.getBounds(), to)) placeOn(pult, screen.getAllDisplays().find((d) => d.id !== to.id));
    if (!output) openOutput(to);
    else if (!isOn(output.getBounds(), to)) placeOn(output, to);
  }
  if (!screen.getAllDisplays().some((d) => isOn(pult.getBounds(), d))) placeOn(pult, screen.getPrimaryDisplay());
  tellScreens();
}

function openOutput(display) {
  const win = output = appWindow("output", { ...display.workArea, backgroundColor: "#000000", autoHideMenuBar: true, skipTaskbar: true, focusable: isMac || process.platform === "linux", title: "Екран для гостей" });
  win.once("show", () => { setFull(win, true); if (pult) focus(pult); });
  // Клавіші та клікер мають потрапляти до пульта, навіть якщо клацнули по проєктору.
  win.on("focus", () => { if (pult) setTimeout(() => pult && pult.focus(), 50); });
  win.on("close", () => { if (target() && show.live && !quitting) wanted = false; });
  win.on("closed", () => { if (output === win) output = null; tellScreens(); });
}

function tellScreens() {
  if (!pult) return;
  const to = target();
  tellPult("screens", { screens: screenNames(screen.getAllDisplays()), target: to && to.id, on: Boolean(output), size: to ? { width: to.bounds.width, height: to.bounds.height } : { width: 1920, height: 1080 } });
}

// На Mac «простий» повний екран не гасить другий монітор, коли в системі вимкнено окремі простори для екранів.
const setFull = (win, on) => (isMac ? win.setSimpleFullScreen(on) : win.setFullScreen(on));
const isFull = (win) => (isMac ? win.isSimpleFullScreen() : win.isFullScreen());

function placeOn(win, display) {
  const full = isFull(win);
  if (full) setFull(win, false);
  if (win.isMaximized()) win.unmaximize();
  const { x, y, width, height } = display.workArea, now = win.getBounds();
  win.setBounds(win === output ? display.workArea : { x, y, width: Math.min(now.width, width), height: Math.min(now.height, height) });
  if (full) setFull(win, true);
}

/* ---------- Зв'язок із пультом ---------- */

let djPage = null; // сторінка екрана діджея в пульті: її картинку показує й вікно на проєкторі

// Сторінка гри в <webview>. role: host (керування), show (екран для гостей) або dj.
async function openWeb(sender, { id, url, scene, role }) {
  const wc = webContents.fromId(id);
  if (!wc || wc.hostWebContents !== sender || !["game", "dj"].includes(kindOf(url, SITE))) return;
  if (!wc.debugger.isAttached()) {
    guard(wc, scene);
    if (role === "show") retryQuietly(wc, url);
    else keepOnline(wc, url);
    if (role === "dj") { djPage = wc; wc.once("destroyed", () => { if (djPage === wc) djPage = null; }); }
    // Пульт має знати, яку саме гру відкрито: після демо чи вибору вікторини адреса змінюється.
    if (role === "host") wc.on("did-navigate", (e, now) => tellPult("page", { scene, show: showUrl(now, SITE) }));
    await useOwnFiles(wc, SITE).catch(() => {});
  }
  if (!wc.isDestroyed()) load(wc, url);
}

// На проєкторі не показуємо «Немає інтернету»: лишається попередня сцена, а сторінка пробує ще раз.
function retryQuietly(wc, url) {
  wc.on("did-fail-load", (e, code, text, failed, isMainFrame) => {
    if (isMainFrame && code !== -3) setTimeout(() => { if (!wc.isDestroyed()) load(wc, url); }, RETRY_MS);
  });
}

let flushing;
function listenToPages() {
  const from = (win, run) => (e, data) => { if (win() && e.sender === win().webContents && e.senderFrame === e.sender.mainFrame) run(data, e.sender); };
  const fromPult = (run) => from(() => pult, run), fromOutput = (run) => from(() => output, run);
  ipcMain.on("web", (e, data) => { if ([pult, output].some((w) => w && w.webContents === e.sender)) openWeb(e.sender, data).catch(() => {}); });
  ipcMain.on("hello", (e) => {
    if (pult && e.sender === pult.webContents) { pultReady = true; tellScreens(); if (pending) { tellPult("open", pending); pending = null; } }
    else if (output && e.sender === output.webContents) output.webContents.send("show", show);
  });
  ipcMain.on("show", fromPult((next) => {
    show = next;
    // Заставки мають пережити й раптове вимкнення комп'ютера: сама система записує їх на диск із затримкою.
    flushing ||= setTimeout(() => { flushing = null; session.defaultSession.flushStorageData(); }, 1500);
    if (next.take) wanted = true;
    arrange();
    if (output) output.webContents.send("show", show);
  }));
  ipcMain.on("output:off", fromPult(() => { wanted = false; arrange(); }));
  ipcMain.on("output:on", fromPult(() => { wanted = true; arrange(); }));
  ipcMain.on("shown", fromOutput((id) => tellPult("shown", id)));
  ipcMain.on("screens:pick", fromPult((id) => { if (screen.getAllDisplays().some((d) => d.id === id)) { picked = id; arrange(); } }));
  ipcMain.on("site", fromPult((path) => { if (isOurs(SITE + path)) openSite(SITE + path); }));
  // Картинка екрана діджея для проєктора: сторінка питає дозвіл лише після «дії користувача», тож запускаємо її звідси.
  const mirror = (data, wc) => { wc.executeJavaScript("mirrorDj()", true).catch(() => {}); };
  ipcMain.on("dj:mirror", fromOutput(mirror));
  ipcMain.on("dj:mirror", fromPult(mirror));
}

// Те, на що пульт чекає відповіді.
function answerPult() {
  const asked = (run) => async (e, data) => { if (!pult || e.senderFrame !== pult.webContents.mainFrame) return null; try { return await run(data); } catch { return null; } };
  ipcMain.handle("snap", asked(async (rect) => (await pult.webContents.capturePage(rect)).toJPEG(90)));
  // Браузер не читає HEIC з iPhone. На Mac його перетворює системна програма sips, на Windows пульт просить JPG.
  ipcMain.handle("heic", asked(async (file) => {
    if (!isMac || !path.isAbsolute(file) || !/\.hei[cf]$/i.test(file)) return null;
    const dir = await fs.promises.mkdtemp(path.join(app.getPath("temp"), "es-heic-")), out = path.join(dir, "photo.jpg");
    try {
      await promisify(execFile)("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "92", "-Z", "3840", file, "--out", out], { timeout: 30000 });
      return await fs.promises.readFile(out);
    } finally { fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  }));
}

// Гра або екран діджея, які відкрили на сайті: стають сценою в пульті.
let pending = null, pultReady = false;
function openScene(url) {
  const data = { scene: sceneOf(url, SITE), url };
  if (pult && pultReady) tellPult("open", data); else pending = data;
  openPult();
}

/* ---------- Посилання ---------- */

function route(url) {
  const kind = kindOf(url, SITE);
  if (kind === "game" || kind === "dj") openScene(url);
  else if (kind === "external") shell.openExternal(url);
  else if (kind === "site") openSite(url);
}

// scene: яку сцену показує ця сторінка в пульті; у вікна кабінету її немає.
function guard(wc, scene) {
  wc.setWindowOpenHandler(({ url }) => { route(url); return { action: "deny" }; });
  wc.on("will-navigate", (e) => {
    const kind = kindOf(e.url, SITE);
    if (scene ? sceneOf(e.url, SITE) === scene : kind === "site") return; // звичайний перехід у тому самому вікні
    e.preventDefault();
    // «На головну» у грі: повертаємося до пульта, гра лишається відкритою.
    if (scene && kind === "site") tellPult("leave", scene);
    if (!scene || kind !== "site" || new URL(e.url).pathname !== "/" || new URL(e.url).hash) route(e.url);
    // Оплату відкрив звичайний браузер, а ця сторінка лишилася: кажемо їй те саме, що після кнопки «Назад»,
    // щоб кнопка оплати знову працювала.
    if (kind === "external") wc.executeJavaScript("dispatchEvent(new Event('pageshow'))").catch(() => {});
  });
  // Сторінка просить не закривати її через незбережені зміни (таймінг).
  wc.on("will-prevent-unload", (e) => {
    const leave = dialog.showMessageBoxSync(BrowserWindow.fromWebContents(wc) || pult, {
      type: "question", buttons: ["Залишитися", "Вийти без збереження"], defaultId: 0, cancelId: 0,
      message: "Є незбережені зміни", detail: "Якщо вийти зараз, вони зникнуть.",
    });
    if (leave === 1) e.preventDefault();
  });
}

/* ---------- Немає зв'язку ---------- */

function keepOnline(wc, firstUrl) {
  let wanted = firstUrl, timer = null;
  const stop = () => { clearInterval(timer); timer = null; };
  const showOffline = (url, why) => {
    wanted = url;
    wc.loadFile(OFFLINE, { query: { url, why } }).catch(() => {});
    if (!timer) timer = setInterval(async () => {
      try { if ((await net.fetch(`${SITE}/api/health`, { cache: "no-store" })).ok && timer) { stop(); load(wc, wanted); } } catch { /* ще немає зв'язку */ }
    }, RETRY_MS);
  };
  wc.on("did-fail-load", (e, code, text, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && isOurs(url)) showOffline(url, "offline"); // -3: перехід перервали навмисно
  });
  wc.on("did-navigate", (e, url, status) => {
    if (!isOurs(url)) return;
    if (status >= 500) showOffline(url, "server"); else stop();
  });
  wc.on("render-process-gone", (e, { reason }) => { if (reason !== "clean-exit") load(wc, wc.getURL() || wanted); });
  wc.once("destroyed", stop);
}

/* ---------- Дозволи та звук ---------- */

function setupSession() {
  const ses = session.defaultSession;
  const allowed = ["fullscreen", "screen-wake-lock", "clipboard-sanitized-write", "display-capture"];
  const guest = (wc, permission) => permission === "fullscreen" && wc?.getType() === "webview"; // розміром сцени керує пульт
  ses.setPermissionCheckHandler((wc, permission, origin) => isOurs(origin) && !guest(wc, permission) && (permission === "media" || allowed.includes(permission)));
  ses.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (!isOurs(details.requestingUrl || wc.getURL()) || guest(wc, permission)) return done(false);
    if (permission !== "media") return done(allowed.includes(permission));
    if (details.mediaTypes?.includes("video")) return done(false); // камера потрібна гостям у телефоні, а не ведучому
    done(isMac ? await systemPreferences.askForMediaAccess("microphone") : true);
  });
  // «Звук комп'ютера» на екрані діджея. Сторінці потрібен лише звук, тому замість знімка всього
  // екрана віддаємо картинку її ж власного вікна.
  ses.setDisplayMediaRequestHandler((request, answer) => {
    const done = (streams) => { try { answer(streams); } catch { /* так Electron повідомляє сторінці про відмову */ } };
    if (!isOurs(request.securityOrigin) || !request.frame) return done({});
    // Вікно на проєкторі та сам пульт просять картинку екрана діджея. Дозвіл на запис екрана для цього не потрібен.
    if ([output, pult].some((w) => w && request.frame === w.webContents.mainFrame)) return done(djPage ? { video: djPage.mainFrame } : {});
    done({ video: request.frame, ...(request.audioRequested && { audio: "loopback" }) });
  });
}

/* ---------- Меню ---------- */

function setupMenu() {
  const current = () => BrowserWindow.getFocusedWindow();
  const moveScreen = () => { const to = target(); if (to) { picked = nextDisplay(screen.getAllDisplays(), to.id).id; arrange(); } };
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
      { label: "Пульт", accelerator: "CmdOrCtrl+1", click: openPult },
      { label: "Кабінет", accelerator: "CmdOrCtrl+2", click: () => openSite() },
      { label: "Назад", accelerator: "CmdOrCtrl+[", click: () => { const h = current()?.webContents.navigationHistory; if (h?.canGoBack()) h.goBack(); } },
      { label: "Оновити кабінет", accelerator: "CmdOrCtrl+R", click: () => { if (site && current() === site) site.webContents.reload(); } }, { type: "separator" },
      { label: "Показати гостям або прибрати з проєктора", accelerator: "CmdOrCtrl+Shift+G", click: () => { wanted = !output; arrange(); } },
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

let quitting = false;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => openPult());
  app.whenReady().then(() => {
    nativeTheme.themeSource = "dark"; // рамка вікна в тон сайту
    setupSession();
    setupMenu();
    listenToPages();
    answerPult();
    openPult();
    // Системі потрібна мить, щоб розставити екрани.
    let moved;
    const later = () => { clearTimeout(moved); moved = setTimeout(arrange, 1000); };
    screen.on("display-added", later);
    screen.on("display-removed", later);
    app.on("activate", () => { if (!pult) openPult(); });
  });
  app.on("before-quit", (e) => {
    if (quitting || !pult || !show.live) { quitting = true; return; }
    e.preventDefault();
    if (dialog.showMessageBoxSync(pult, { type: "question", buttons: ["Залишитися", "Вийти"], defaultId: 0, cancelId: 0, message: "Вийти з Event Space?", detail: "Гра зупиниться, а з екрана для гостей усе зникне." }) === 1) { quitting = true; app.quit(); }
  });
  app.on("window-all-closed", () => { if (!isMac) app.quit(); });
}
