// «Лови мить», режим «Повтори фото»: раунди, перевірка фото, приклади ведучого.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const game = require("../src/games/catch-moment/game");
const { createApp } = require("../src/app");

const jpeg = (n = 300) => "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(n)]).toString("base64");
function room(settings = {}, examples = ["a", "b", "c"], more = {}) {
  const r = { id: crypto.randomBytes(3).toString("hex"), players: new Map(), guest: false, ...game.createState({ settings: game.cleanSettings({ mode: "photo", ...settings }), examples, ...more }) };
  const join = (id, name) => { const p = { id, name, hue: 1, ws: {}, ...game.createPlayer(r, {}) }; r.players.set(id, p); return p; };
  const shoot = (p, ex, photo = jpeg()) => { p.shotAt = 0; game.onPlayerMessage(r, p, { t: "shot", ex, photo }); };
  return { r, join, shoot, host: (o) => game.onHostMessage(r, o), hs: () => game.hostState(r, Date.now()), ps: (p) => game.playerState(r, p, Date.now()) };
}

test("раунди йдуть за чергою прикладів, найкраще фото лишається в галереї", () => {
  const g = room(), ann = g.join("1", "Стіл 5"), bob = g.join("2", "Боб");
  assert.equal(g.ps(ann).ex, null, "до старту приклад не видно");
  g.host({ t: "show" }); assert.equal(g.hs().cur, "a"); assert.equal(g.ps(ann).ex, "a");
  g.shoot(ann, "a"); g.shoot(bob, "a");
  let s = g.hs(); assert.deepEqual(s.shots.map((x) => x.name), ["Стіл 5", "Боб"]);
  assert.ok(game.getPhoto(g.r.id, s.shots[0].id));
  g.host({ t: "stop" }); g.host({ t: "best", id: s.shots[1].id });
  assert.equal(g.ps(bob).best, true); assert.equal(g.ps(ann).best, false);
  const late = g.join("3", "Пізній");
  g.host({ t: "show" }); assert.equal(g.hs().cur, "b"); assert.equal(g.ps(late).ex, "b", "зайти можна будь-коли");
  g.host({ t: "show", ex: "c" }); assert.equal(g.hs().next, null, "усі приклади вже показано");
  g.host({ t: "finish" }); s = g.hs();
  assert.equal(s.gallery.length, 1, "порожніх раундів у галереї немає"); assert.equal(g.ps(bob).best, true);
  const id = s.gallery[0].shots[0].id;
  g.host({ t: "restart" }); assert.equal(g.hs().phase, "lobby"); assert.equal(game.getPhoto(g.r.id, id), null);
});

test("гість може перезняти: лишається одне, останнє фото", () => {
  const g = room(), p = g.join("1", "А"); g.host({ t: "show" });
  g.shoot(p, "a"); const first = g.ps(p).mine; g.host({ t: "best", id: first }); g.shoot(p, "a");
  assert.equal(g.hs().shots.length, 1); assert.notEqual(g.ps(p).mine, first); assert.deepEqual(g.hs().best, {}); assert.equal(game.getPhoto(g.r.id, first), null);
});

test("фото не до того прикладу, після кінця або не JPEG не приймаємо", () => {
  const g = room(), p = g.join("1", "А");
  g.shoot(p, "a"); assert.equal(g.hs().shots.length, 0);
  g.host({ t: "show" });
  g.shoot(p, "b"); g.shoot(p, "a", "data:image/png;base64,AAAA"); g.shoot(p, "a", jpeg(200000));
  assert.equal(g.hs().shots.length, 0); assert.ok(g.ps(p).note);
  g.host({ t: "stop" }); g.shoot(p, "a"); assert.equal(g.hs().shots.length, 1, "фото, що було в дорозі, встигає");
  const q = g.join("2", "Б"); g.r.rp.closedAt -= 60000; g.shoot(q, "a"); assert.equal(g.hs().shots.length, 1);
});

test("перевірка: до схвалення фото не на екрані", () => {
  const g = room({ check: true }), p = g.join("1", "А"); g.host({ t: "show" }); g.shoot(p, "a");
  let s = g.hs(); assert.equal(s.shots.length, 0); assert.equal(s.pending.length, 1); assert.equal(g.ps(p).wait, true);
  g.host({ t: "best", id: s.pending[0].id }); assert.deepEqual(g.hs().best, {});
  g.host({ t: "approve", id: s.pending[0].id }); assert.equal(g.hs().shots.length, 1); assert.equal(g.ps(p).wait, false);
  g.host({ t: "remove", id: g.hs().shots[0].id }); assert.equal(g.ps(p).mine, null); assert.match(g.ps(p).note, /не показав/);
});

test("таймер закінчує зйомку сам", () => {
  const g = room({ photoSecs: 30 }); g.host({ t: "show" });
  assert.equal(g.hs().left, 30); game.tick(g.r, Date.now() + 31000); assert.equal(g.hs().phase, "pick");
});

test("режим змінюється лише до початку або після фіналу; у демо без акаунта його немає", () => {
  const g = room(); g.host({ t: "show" });
  g.host({ t: "settings", settings: { mode: "song" } }); assert.equal(g.hs().mode, "photo");
  g.host({ t: "settings", settings: { title: "Червона овечка<b>" } }); assert.equal(g.hs().title, "Червона овечка b");
  g.host({ t: "finish" }); g.host({ t: "settings", settings: { mode: "song" } });
  assert.equal(g.hs().phase, "lobby"); assert.equal(g.hs().mode, undefined);
  g.host({ t: "settings", settings: { mode: "photo" } }); assert.equal(g.hs().mode, "photo");
  assert.equal(game.prepareDemo({ settings: { mode: "photo" } }).settings.mode, "song");
});

test("ведучий прибрав приклад посеред гри: раунд не ламається", async () => {
  const g = room({}, ["a", "b"], { loadExamples: async () => ["b"] }), p = g.join("1", "А");
  g.host({ t: "show" }); g.shoot(p, "a"); g.host({ t: "examples" }); await new Promise((r) => setImmediate(r));
  assert.deepEqual(g.hs().list, ["b"]); assert.equal(g.hs().cur, null); assert.equal(g.hs().phase, "lobby"); assert.equal(g.r.rp.shots.length, 0);
});

test("приклади: додати, переставити, прибрати; чужих не видно", async (t) => {
  const SECRET = "x".repeat(40), rows = [];
  const users = { u1: { id: "u1", status: "ACTIVE", emailVerifiedAt: new Date() }, u2: { id: "u2", status: "ACTIVE", emailVerifiedAt: new Date() }, u3: { id: "u3", status: "ACTIVE", emailVerifiedAt: null } };
  const of = (w) => rows.filter((x) => (!w.id || x.id === w.id) && (!w.userId || x.userId === w.userId));
  const prisma = {
    user: { findUnique: async ({ where }) => users[where.id] || null },
    device: { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], upsert: async () => ({}), create: async () => ({}), updateMany: async () => ({ count: 0 }) },
    momentExample: {
      findMany: async ({ where }) => of(where).sort((a, b) => a.pos - b.pos).map((x) => ({ id: x.id })), findFirst: async ({ where }) => of(where)[0] || null, findUnique: async ({ where }) => of(where)[0] || null,
      aggregate: async ({ where }) => ({ _count: of(where).length, _max: { pos: of(where).length ? Math.max(...of(where).map((x) => x.pos)) : null } }),
      create: async ({ data }) => { rows.push(data); return data; }, update: async ({ where, data }) => Object.assign(of(where)[0], data),
      deleteMany: async ({ where }) => { const x = of(where); x.forEach((y) => rows.splice(rows.indexOf(y), 1)); return { count: x.length }; },
    },
    $transaction: (list) => Promise.all(list),
  };
  const server = http.createServer(createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://localhost" }));
  await new Promise((r) => server.listen(0, r)); t.after(() => server.close());
  const call = async (u, method, path = "", body, type = "image/jpeg") => {
    const r = await fetch(`http://localhost:${server.address().port}/api/moment-examples${path}`, { method, body, headers: { cookie: `funhost_token=${jwt.sign({ sub: u }, SECRET)}`, ...(body && { "content-type": type }) } });
    return { status: r.status, type: r.headers.get("content-type"), data: /json/.test(r.headers.get("content-type")) ? await r.json() : null };
  };
  const file = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(500)]);
  assert.equal((await call("nobody", "GET")).status, 401);
  assert.equal((await call("u3", "POST", "", file())).status, 403);
  assert.equal((await call("u1", "POST", "", Buffer.from("not a photo, just text ".repeat(9)))).status, 400);
  assert.equal((await call("u1", "POST", "", Buffer.concat([file(), Buffer.alloc(420 * 1024)]))).status, 413);
  await call("u1", "POST", "", file()); const { status, data } = await call("u1", "POST", "", file());
  assert.equal(status, 201); const [a, b] = data.examples; assert.ok(a && b);
  assert.deepEqual((await call("u1", "PUT", "/order", JSON.stringify({ ids: [b, "чужий"] }), "application/json")).data.examples, [b, a]);
  assert.equal((await call("u1", "GET", "/" + a)).type, "image/jpeg");
  assert.equal((await call("u2", "GET", "/" + a)).status, 404);
  assert.equal((await call("u2", "DELETE", "/" + a)).data.examples.length, 0); assert.equal(rows.length, 2);
  assert.deepEqual((await call("u1", "DELETE", "/" + a)).data.examples, [b]);
  assert.equal((await call("u1", "GET", "/" + a)).status, 404);
  assert.equal((await fetch(`http://localhost:${server.address().port}/api/moment-example/123456/${b}`)).status, 404, "без відкритої кімнати приклад не віддаємо");
});
