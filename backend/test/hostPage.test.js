const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { createApp } = require("../src/app");
const { attachGames } = require("../src/games/registry");
const { slugify, hostPageSchema } = require("../src/lib/hostPage");
const { claim, demoUntil, DEMO_COOKIE, COOLDOWN_MS } = require("../src/lib/guestDemo");
const { DEMO_MS } = require("../src/lib/access");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;

function fakePrisma() {
  const users = [
    { id: "u1", name: "Мурован", status: "ACTIVE", emailVerifiedAt: new Date() },
    { id: "u2", name: "Мурован", status: "ACTIVE", emailVerifiedAt: new Date() },
    { id: "u3", name: "Без пошти", status: "ACTIVE", emailVerifiedAt: null },
  ];
  const pages = [];
  const find = (where) => pages.find((p) => Object.entries(where).every(([k, v]) => p[k] === v)) ?? null;
  return {
    users, pages,
    user: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) ?? null },
    hostPage: {
      findUnique: async ({ where }) => { const p = find(where); return p && { ...p, user: users.find((u) => u.id === p.userId) }; },
      create: async ({ data }) => { if (find({ slug: data.slug }) || find({ userId: data.userId })) throw Object.assign(new Error("dup"), { code: "P2002" }); const p = { about: "", phone: "", telegram: "", instagram: "", hiddenGames: [], ...data }; pages.push(p); return p; },
      update: async ({ where, data }) => Object.assign(find(where), data),
    },
  };
}

async function start(prisma) {
  delete process.env.DATABASE_URL; // каталог із games.json
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "dist-"));
  fs.writeFileSync(path.join(dist, "index.html"), "<html><head><title>FunHost</title></head><body></body></html>");
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "https://funhost.app", admins: [], staticDir: dist });
  const server = http.createServer(app);
  const events = [];
  const hub = attachGames(server, { jwtSecret: SECRET, frontendUrl: "https://funhost.app", services: { prisma }, canHost: async () => false, onEvent: (e) => events.push(e) });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const call = async (p, { method = "GET", ck, data } = {}) => {
    const headers = {}; if (ck) headers.cookie = ck; if (data) headers["content-type"] = "application/json";
    const res = await fetch(`http://localhost:${port}${p}`, { method, headers, body: data ? JSON.stringify(data) : undefined });
    const text = await res.text(); let json = {}; try { json = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, json, text, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
  };
  const host = (game, ck, msg) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}/ws/${game}`, { headers: ck ? { cookie: ck } : {} });
    ws.on("open", () => ws.send(JSON.stringify({ t: "host", ...msg }))); ws.on("error", reject);
    ws.on("message", (d) => { const m = JSON.parse(d); if (m.t === "room" || m.t === "err") { ws.terminate(); resolve(m); } });
  });
  return { call, host, events, close: () => { hub.close(); server.close(); fs.rmSync(dist, { recursive: true }); } };
}

test("slug and contacts are normalised", () => {
  assert.equal(slugify("Ведучий Сергій Щур"), "veduchyi-serhii-shchur");
  assert.equal(slugify("  O'Neil & Co!! "), "oneil-co");
  assert.equal(slugify("😀"), "");
  const ok = hostPageSchema.parse({ name: "Аня", telegram: "https://t.me/anna_show?x=1", instagram: "@anna.show", phone: "+380 (67) 123-45-67" });
  assert.equal(ok.telegram, "anna_show"); assert.equal(ok.instagram, "anna.show");
  assert.equal(hostPageSchema.safeParse({ name: "Аня", telegram: "javascript:alert(1)" }).success, false);
  assert.equal(hostPageSchema.safeParse({ name: "Аня", phone: "abc" }).success, false);
});

test("guest demo: 5 minutes per game, once a day, tampering is ignored", () => {
  const t0 = Date.now();
  const a = claim(null, SECRET, "loud-races", t0);
  assert.equal(demoUntil(a.token, SECRET, "loud-races", t0 + 1000), t0 + DEMO_MS);
  assert.equal(demoUntil(a.token, SECRET, "photo-tree", t0 + 1000), 0, "інша гра — окреме демо");
  assert.ok(claim(a.token, SECRET, "loud-races", t0 + 60000).token, "оновлення сторінки в межах 5 хвилин");
  assert.equal(claim(a.token, SECRET, "loud-races", t0 + DEMO_MS + 1).retryAt, t0 + COOLDOWN_MS);
  assert.equal(demoUntil(a.token, "y".repeat(40), "loud-races", t0), 0);
  assert.equal(demoUntil(jwt.sign({ sub: "u1" }, SECRET), SECRET, "loud-races", t0), 0, "cookie входу не дає демо");
});

test("host page API: permanent link, owner edits, public view, demo launches every game", async () => {
  const prisma = fakePrisma();
  const s = await start(prisma);
  try {
    assert.equal((await s.call("/api/host-pages/mine", { method: "POST" })).status, 401);
    assert.equal((await s.call("/api/host-pages/mine", { method: "POST", ck: cookie("u3") })).status, 403);
    assert.equal((await s.call("/api/host-pages/mine", { method: "POST", ck: cookie("u1") })).json.page.slug, "murovan");
    assert.equal((await s.call("/api/host-pages/mine", { method: "POST", ck: cookie("u2") })).json.page.slug, "murovan-2");

    const saved = await s.call("/api/host-pages/mine", { method: "PUT", ck: cookie("u1"), data: { name: 'Олег <script>"', telegram: "@oleg_show", hiddenGames: ["photo-tree"], slug: "hacked" } });
    assert.equal(saved.status, 200); assert.equal(saved.json.page.slug, "murovan", "посилання не змінюється");
    assert.equal((await s.call("/api/host-pages/mine", { method: "PUT", ck: cookie("u1"), data: { name: "" } })).status, 400);

    const pub = await s.call("/api/host-pages/murovan");
    assert.equal(pub.json.page.telegram, "oleg_show");
    assert.equal("userId" in pub.json.page || "email" in pub.json.page || "user" in pub.json.page, false);
    assert.equal((await s.call("/api/host-pages/nema")).status, 404);

    const html = await s.call("/p/murovan");
    assert.match(html.text, /og:title" content="Олег &#60;script&#62;&#34;/); assert.doesNotMatch(html.text, /<script>/);
    assert.equal((await s.call("/p/nema")).status, 404); assert.equal((await s.call("/p/pryklad")).status, 200);

    assert.equal((await s.call("/api/host-pages/murovan/demo", { method: "POST", data: { game: "photo-tree" } })).status, 404, "прихована гра");
    assert.equal((await s.host("loud-races", "", { guestDemo: true })).code, "demo_end", "без дозволу демо немає");
    assert.equal((await s.host("loud-races", "", {})).code, "auth");

    let ck = "";
    for (const g of require("../src/modules/catalog/games.json")) {
      const d = await s.call("/api/host-pages/murovan-2/demo", { method: "POST", ck, data: { game: g.id } });
      assert.equal(d.status, 200, g.id); assert.ok(d.cookie.startsWith(DEMO_COOKIE)); ck = d.cookie;
      assert.equal(d.json.url, `/games/${g.id}/host.html?demo=murovan-2`);
      const r = await s.host(g.id, ck, { guestDemo: true, quiz: "demo", ceremony: "demo" });
      assert.equal(r.t, "room", g.id + ": " + r.msg);
    }
    assert.ok(s.events.filter((e) => e.type === "room_created").every((e) => e.demo && e.userId === null));
    assert.equal((await s.host("loud-races", ck, {})).code, "auth", "демо не замінює вхід");

    prisma.users[0].status = "SUSPENDED";
    assert.equal((await s.call("/api/host-pages/murovan")).status, 404);
  } finally { s.close(); }
});
