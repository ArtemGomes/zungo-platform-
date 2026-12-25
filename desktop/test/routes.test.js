const test = require("node:test");
const assert = require("node:assert/strict");
const { kindOf, showUrl, sceneOf, ownGameFile, appFile, guestDisplay, screenNames, isOn, nextDisplay } = require("../src/routes");

const SITE = "https://funhost.app";
const kind = (url) => kindOf(url, SITE);

test("ігри й екран діджея стають сценами пульта", () => {
  assert.equal(kind(`${SITE}/games/loud-races/host.html`), "game");
  assert.equal(kind(`${SITE}/games/evening-quiz/host.html?quiz=5`), "game");
  assert.equal(kind(`${SITE}/demo/photo-tree`), "game");
  assert.equal(kind(`${SITE}/dj/screen.html`), "dj");
});

test("решта сторінок Event Space лишається звичайними", () => {
  for (const p of ["/", "/#account", "/games/loud-races/play.html?r=123456", "/games/photo-tree/remote.html", "/t/abc", "/dj/form.html"]) assert.equal(kind(SITE + p), "site", p);
});

test("чужі адреси йдуть у систему, небезпечні блокуються", () => {
  for (const u of ["https://t.me/funhost", "mailto:support@funhost.app", "tel:+380", "https://funhost.app.evil.com/games/x/host.html", "http://funhost.app/"]) assert.equal(kind(u), "external", u);
  for (const u of ["file:///etc/passwd", "javascript:alert(1)", "smb://host/x", "не адреса"]) assert.equal(kind(u), "blocked", u);
});

test("із застосунку беруться лише сторінка ведучого та спільний скрипт", () => {
  const own = (path) => ownGameFile(SITE + path, SITE);
  assert.equal(own("/games/evening-quiz/host.html?show=1"), "evening-quiz/host.html");
  assert.equal(own("/games/_shared/funhost-game.js"), "_shared/funhost-game.js");
  assert.equal(own("/games/catch-moment/repeat-host.js"), "catch-moment/repeat-host.js");
  for (const p of ["/games/evening-quiz/play.html", "/games/_shared/qrcode.js", "/games/x/../../etc/host.html", "/dj/screen.html"]) assert.equal(own(p), null, p);
  assert.equal(ownGameFile("https://evil.com/games/evening-quiz/host.html", SITE), null);
});

test("адреса екрана для гостей", () => {
  const show = (path) => showUrl(SITE + path, SITE);
  assert.equal(show("/games/evening-quiz/host.html?quiz=5"), `${SITE}/games/evening-quiz/host.html?show=1`);
  assert.equal(show("/games/ceremony/host.html?demo=murovan-2"), `${SITE}/games/ceremony/host.html?show=1&demo=murovan-2`);
  assert.equal(show("/demo/ceremony"), null);
  assert.equal(show("/dj/screen.html"), null);
  assert.equal(showUrl("file:///offline.html?url=x", SITE), null);
});

test("екран для гостей визначається сам, але вибір ведучого головніший", () => {
  const [a, b, c] = [{ id: 1, internal: true }, { id: 2 }, { id: 3 }];
  assert.equal(guestDisplay([a, b], 1), b);
  assert.equal(guestDisplay([a, b], 2), b, "вікно ведучого на проєкторі: гра все одно йде на проєктор");
  assert.equal(guestDisplay([b, c], 2), c);
  assert.equal(guestDisplay([a, b, c], 1, 3), c);
  assert.equal(guestDisplay([a, b], 1, 3), b, "вибраний екран від'єднали");
  assert.equal(guestDisplay([a], 1, 1), null);
  assert.equal(nextDisplay([a, b, c], 3), a);
  assert.equal(nextDisplay([a], 1), a);
});

test("вікно від'єднаного проєктора не вважається видимим", () => {
  const laptop = { bounds: { x: 0, y: 0, width: 1440, height: 900 } };
  assert.equal(isOn({ x: 100, y: 50, width: 1280, height: 720 }, laptop), true);
  assert.equal(isOn({ x: 1440, y: 0, width: 1920, height: 1080 }, laptop), false);
});

test("назви екранів зрозумілі, навіть коли система їх не знає", () => {
  const names = (...d) => screenNames(d.map((x, i) => ({ id: i + 1, ...x }))).map((s) => s.name);
  assert.deepEqual(names({ internal: true, label: "Built-in" }, { label: "EPSON PJ" }), ["Екран ноутбука", "EPSON PJ"]);
  assert.deepEqual(names({ label: "" }, { label: "" }), ["Екран 1", "Екран 2"]);
  assert.deepEqual(names({ label: "Dell" }, { label: "Dell" }), ["Dell (1)", "Dell (2)"]);
});

test("файли пульта: лише перелічені, вийти за межі папки не можна", () => {
  const file = (path) => appFile(SITE + "/_app/" + path, SITE);
  assert.deepEqual(file("pult.html"), { from: "app", path: "pult/pult.html" });
  assert.deepEqual(file("games.js"), { from: "site", path: "tg/games.js" });
  assert.deepEqual(file("cover/loud-races"), { from: "site", path: "games/loud-races/cover.jpg" });
  assert.deepEqual(file("cover/random-number"), { from: "site", path: "games/random-number/claw.jpg" });
  assert.deepEqual(file("fonts/fira-sans-400-2.woff2"), { from: "app", path: "fonts/fira-sans-400-2.woff2" });
  for (const p of ["../main.js", "%2e%2e/main.js", "cover/../../x", "main.txt", "constructor", ""]) assert.equal(file(p), null, p);
  assert.equal(appFile("https://evil.com/_app/pult.html", SITE), null);
});

test("усі файли, які просить пульт, є на місці", () => {
  const fs = require("node:fs"), path = require("node:path");
  const roots = { app: path.join(__dirname, "../src"), site: path.join(__dirname, "../../frontend/public") };
  for (const page of ["pult.html", "output.html", "fonts.css"]) {
    const text = fs.readFileSync(path.join(roots.app, "pult", page), "utf8");
    for (const [, name] of text.matchAll(/(?:src|href)="([^"]+)"|url\(([^)]+)\)/g)) if (name) assert.ok(fs.existsSync(path.join(roots[appFile(`${SITE}/_app/${name}`, SITE).from], appFile(`${SITE}/_app/${name}`, SITE).path)), name);
  }
});

test("сцена пульта за адресою", () => {
  const scene = (path) => sceneOf(SITE + path, SITE);
  assert.equal(scene("/games/evening-quiz/host.html?quiz=5"), "evening-quiz");
  assert.equal(scene("/demo/photo-tree"), "photo-tree");
  assert.equal(scene("/dj/screen.html"), "dj");
  assert.equal(scene("/#account"), null);
});
