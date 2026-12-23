const test = require("node:test");
const assert = require("node:assert/strict");
const { kindOf, showUrl, guestDisplay, isOn, nextDisplay } = require("../src/routes");

const SITE = "https://funhost.app";
const kind = (url) => kindOf(url, SITE);

test("ігри й екран діджея відкриваються окремими вікнами", () => {
  assert.equal(kind(`${SITE}/games/loud-races/host.html`), "game");
  assert.equal(kind(`${SITE}/games/evening-quiz/host.html?quiz=5`), "game");
  assert.equal(kind(`${SITE}/demo/photo-tree`), "game");
  assert.equal(kind(`${SITE}/dj/screen.html`), "dj");
});

test("решта сторінок FunHost лишається звичайними", () => {
  for (const p of ["/", "/#account", "/games/loud-races/play.html?r=123456", "/games/photo-tree/remote.html", "/t/abc", "/dj/form.html"]) assert.equal(kind(SITE + p), "site", p);
});

test("чужі адреси йдуть у систему, небезпечні блокуються", () => {
  for (const u of ["https://t.me/funhost", "mailto:support@funhost.app", "tel:+380", "https://funhost.app.evil.com/games/x/host.html", "http://funhost.app/"]) assert.equal(kind(u), "external", u);
  for (const u of ["file:///etc/passwd", "javascript:alert(1)", "smb://host/x", "не адреса"]) assert.equal(kind(u), "blocked", u);
});

test("адреса екрана для гостей", () => {
  const show = (path) => showUrl(SITE + path, SITE);
  assert.equal(show("/games/evening-quiz/host.html?quiz=5"), `${SITE}/games/evening-quiz/host.html?show=1`);
  assert.equal(show("/games/ceremony/host.html?demo=murovan-2"), `${SITE}/games/ceremony/host.html?show=1&demo=murovan-2`);
  assert.equal(show("/demo/ceremony"), null);
  assert.equal(show("/dj/screen.html"), null);
  assert.equal(showUrl("file:///offline.html?url=x", SITE), null);
});

test("гра йде на екран, де немає головного вікна", () => {
  const [a, b, c] = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(guestDisplay([a, b], 1), b);
  assert.equal(guestDisplay([a, b], 2), a);
  assert.equal(guestDisplay([a], 1), null);
  assert.equal(nextDisplay([a, b, c], 3), a);
  assert.equal(nextDisplay([a], 1), a);
});

test("вікно від'єднаного проєктора не вважається видимим", () => {
  const laptop = { bounds: { x: 0, y: 0, width: 1440, height: 900 } };
  assert.equal(isOn({ x: 100, y: 50, width: 1280, height: 720 }, laptop), true);
  assert.equal(isOn({ x: 1440, y: 0, width: 1920, height: 1080 }, laptop), false);
});
