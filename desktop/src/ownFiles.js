// Що застосунок віддає сторінкам із себе, а не з сайту:
//   1. Пульт і вікно для проєктора (/_app/…): вони живуть за адресою сайту, тому бачать вхід ведучого й стан ігор,
//      але відкриваються навіть без інтернету.
//   2. Бета: сторінку ведучого та спільний скрипт ігор. Екран для гостей (?show=1) є лише в цьому застосунку, на сайті
//      його ще немає. Коли сайт сам навчиться його показувати, застосунок побачить це й перестане підміняти.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const { ownGameFile, appFile } = require("./routes");

const SITE_FILES = app.isPackaged ? path.join(__dirname, "..", "site") : path.join(__dirname, "..", "..", "frontend", "public");
// Чи вміє файл на сайті те, що потрібно пульту. Якщо так, лишаємо його, інакше віддаємо свій.
const MARKS = { "_shared/funhost-game.js": "k === 'panel'", "catch-moment/repeat-host.js": "function follow", "random-number/claw.js": "this.slip = n * 7" };
const PAGE_MARK = "fh-show"; // є в усіх сторінках, які вміють показувати екран для гостей
const STALE = /^(content-type|content-length|content-encoding|transfer-encoding|etag|last-modified|cache-control)$/i;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
const header = (name, value) => ({ name, value });

async function useOwnFiles(wc, site) {
  if (wc.debugger.isAttached()) return;
  const cdp = wc.debugger;
  cdp.attach("1.3");
  const send = (method, params) => cdp.sendCommand(method, params);
  const fulfill = (requestId, body, responseHeaders, responseCode = 200) => send("Fetch.fulfillRequest", { requestId, responseCode, body: body.toString("base64"), responseHeaders });

  const own = async ({ requestId, request }) => {
    const file = appFile(request.url, site);
    if (!file) return fulfill(requestId, Buffer.from(""), [], 404);
    const from = file.from === "app" ? __dirname : SITE_FILES;
    return fulfill(requestId, await fs.promises.readFile(path.join(from, file.path)), [header("Content-Type", TYPES[path.extname(file.path)]), header("Cache-Control", "no-store")]);
  };
  const game = async ({ requestId, request, responseStatusCode, responseHeaders = [] }) => {
    const file = ownGameFile(request.url, site);
    if (!file || (responseStatusCode !== 200 && responseStatusCode !== 304)) return send("Fetch.continueRequest", { requestId });
    if (responseStatusCode === 200) {
      const live = await send("Fetch.getResponseBody", { requestId });
      if (Buffer.from(live.body, live.base64Encoded ? "base64" : "utf8").includes(MARKS[file] || PAGE_MARK)) return send("Fetch.continueRequest", { requestId });
    }
    // Відповідь 304 (сторінку відкрили вдруге) не має Content-Type, а без нього браузер відкидає скрипт: завжди ставимо свій.
    return fulfill(requestId, await fs.promises.readFile(path.join(SITE_FILES, "games", file)), [...responseHeaders.filter((h) => !STALE.test(h.name)), header("Content-Type", TYPES[path.extname(file)]), header("Cache-Control", "no-store")]);
  };
  cdp.on("message", (e, method, params) => {
    if (method !== "Fetch.requestPaused") return;
    const mine = params.request.url.startsWith(`${site}/_app/`);
    (mine ? own(params) : game(params)).catch(() => (mine ? fulfill(params.requestId, Buffer.from(""), [], 404) : send("Fetch.continueRequest", { requestId: params.requestId })).catch(() => {}));
  });
  await send("Fetch.enable", { patterns: [
    { urlPattern: `${site}/_app/*`, requestStage: "Request" },
    ...["*/host.html*", ...Object.keys(MARKS).map((f) => `${f}*`)].map((p) => ({ urlPattern: `${site}/games/${p}`, requestStage: "Response" })),
  ] });
}

module.exports = { useOwnFiles };
