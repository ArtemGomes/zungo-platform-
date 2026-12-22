const test = require("node:test");
const assert = require("node:assert/strict");
const { toCatalogGame } = require("../src/modules/catalog/repository");

test("catalog maps game slug and presentation from the latest version", () => {
  const result = toCatalogGame({
    slug: "loud-races",
    name: "Гучні перегони",
    description: "Гра для компаній",
    versions: [{ config: { category: "Гра", color: "violet", symbol: "⚑" } }],
  });
  assert.deepEqual(result, {
    id: "loud-races",
    name: "Гучні перегони",
    description: "Гра для компаній",
    category: "Гра",
    color: "violet",
    symbol: "⚑",
    palette: { bg: "#242771", deep: "#0C0E32", ac: "#1DEAEA", ink: "#0F1231" },
  });
});

test("catalog provides presentation defaults for games without a version", () => {
  const result = toCatalogGame({ slug: "new-game", name: "Нова гра" });
  assert.equal(result.id, "new-game");
  assert.equal(result.category, "Інтерактивна гра");
  assert.equal(result.description, "");
});
