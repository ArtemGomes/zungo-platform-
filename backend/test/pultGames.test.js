const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { games } = require("../src/games/registry");
const { GAME_NAMES } = require("../src/lib/gameNames");

test("кожна гра виходить разом із пультом у Telegram", () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../frontend/public/tg/games.js"), "utf8"), { window });
  for (const { id } of games) {
    assert.equal(typeof window.PULT.games[id]?.view, "function", `немає екрана пульта для «${id}» у frontend/public/tg/games.js (див. docs/new-game.md)`);
    assert.equal(window.PULT.games[id].name, GAME_NAMES[id], `назва «${id}» у пульті й у gameNames.js різна`);
  }
});
