const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const test = require("node:test");
const { renameBrand } = require("../src/lib/channelSeed");
const { renameBot } = require("../src/lib/telegram");

const ROOT = path.join(__dirname, "..", "..");
// Технічні імена в коді ігор (FunHost.host, FunHostBar) користувачі не бачать.
const CODE = /FunHostBar|FunHost\.(host|player|demo|home|show|showing|share)\b|window\.FunHost\b|FUNHOST_URL\b/g;
function* files(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (!["node_modules", "dist"].includes(f.name)) yield* files(p); }
    else if (/\.(js|jsx|json|html|css|svg)$/.test(f.name)) yield p;
  }
}

test("brand: the old name is not shown anywhere", () => {
  const found = [];
  for (const dir of ["backend/src", "frontend/src", "frontend/public", "frontend/index.html", "desktop"].map((d) => path.join(ROOT, d))) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.statSync(dir).isDirectory() ? files(dir) : [dir]) {
      fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        if (/Fun ?Host|FUN ?HOST/.test(line.replace(CODE, "")) && !/OLD_NAV_TEXT =|renameBrand =/.test(line)) found.push(`${path.relative(ROOT, file)}:${i + 1}`);
      });
    }
  }
  assert.deepEqual(found, [], "платформа тепер зветься Event Space");
});

test("brand: saved texts get the new name, addresses stay", () => {
  assert.equal(renameBrand("**НАВІГАЦІЯ FUNHOST** FunHost, Fun Host [funhost.app](https://funhost.app/p/x)"), "**НАВІГАЦІЯ EVENT SPACE** Event Space, Event Space [funhost.app](https://funhost.app/p/x)");
});

test("brand: the bot is renamed once and only where the old name is", async () => {
  const profile = { Name: { name: "FunHost пульт" }, Description: { description: "Керування іграми" }, ShortDescription: { short_description: "" } }, sent = [];
  const bot = { call: async (m, p) => { const k = m.slice(5); if (m.startsWith("get")) return profile[k]; sent.push([m, p]); profile[k] = p; return true; } };
  await renameBot(bot); await renameBot(bot);
  assert.deepEqual(sent, [["setMyName", { name: "Event Space пульт" }]]);
});
