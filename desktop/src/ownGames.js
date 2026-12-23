// Бета: екран для гостей (?show=1) є лише в цьому застосунку, на сайті його ще немає. Тому сторінку ведучого
// та спільний скрипт ігор беремо із застосунку, а решту (сервер, акаунт, фото, інші файли) з сайту.
// Коли сайт сам навчиться показувати екран для гостей, застосунок побачить це й перестане підміняти.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const { ownGameFile } = require("./routes");

const GAMES = app.isPackaged ? path.join(__dirname, "..", "games") : path.join(__dirname, "..", "..", "frontend", "public", "games");
const MARK = "fh-show"; // є в усіх сторінках, які вміють показувати екран для гостей
const STALE = /^(content-length|content-encoding|transfer-encoding|etag|last-modified|cache-control)$/i;

async function useOwnGames(wc, site) {
  const cdp = wc.debugger;
  cdp.attach("1.3");
  const send = (method, params) => cdp.sendCommand(method, params);
  const answer = async ({ requestId, request, responseStatusCode, responseHeaders = [] }) => {
    const file = ownGameFile(request.url, site);
    if (!file || (responseStatusCode !== 200 && responseStatusCode !== 304)) return send("Fetch.continueRequest", { requestId });
    if (responseStatusCode === 200) {
      const live = await send("Fetch.getResponseBody", { requestId });
      if (Buffer.from(live.body, live.base64Encoded ? "base64" : "utf8").includes(MARK)) return send("Fetch.continueRequest", { requestId });
    }
    const body = await fs.promises.readFile(path.join(GAMES, file));
    return send("Fetch.fulfillRequest", {
      requestId, responseCode: 200, body: body.toString("base64"),
      responseHeaders: [...responseHeaders.filter((h) => !STALE.test(h.name)), { name: "Cache-Control", value: "no-store" }],
    });
  };
  cdp.on("message", (e, method, params) => {
    if (method !== "Fetch.requestPaused") return;
    answer(params).catch(() => send("Fetch.continueRequest", { requestId: params.requestId }).catch(() => {}));
  });
  await send("Fetch.enable", { patterns: ["*/host.html*", "_shared/funhost-game.js*"].map((p) => ({ urlPattern: `${site}/games/${p}`, requestStage: "Response" })) });
}

module.exports = { useOwnGames };
