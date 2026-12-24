const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const fs = require("node:fs");
const path = require("node:path");
const cookieParser = require("cookie-parser");
const { createNewsRouter, createNewsAdminRouter } = require("../src/routes/news");

const SECRET = "x".repeat(40);

function fakePrisma() {
  const old = new Date("2026-12-01"), users = [
    { id: "host", email: "h@x.com", status: "ACTIVE", emailVerifiedAt: old, createdAt: old, newsSeenAt: null },
    { id: "boss", email: "b@x.com", status: "ACTIVE", emailVerifiedAt: old, createdAt: old, newsSeenAt: null },
  ];
  const news = []; let seq = 0;
  const match = (where) => (n) => !where || (n.publishedAt && !(n.publishedAt <= where.publishedAt.gt));
  return { users, news,
    user: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) || null, update: async ({ where, data }) => Object.assign(users.find((u) => u.id === where.id), data) },
    device: { findUnique: async () => ({ id: "d", userId: "host", status: "ACTIVE", lastSeenAt: new Date() }), update: async () => ({}), updateMany: async () => ({ count: 0 }) },
    siteNews: {
      findMany: async ({ where, orderBy, take }) => { const k = Object.keys(orderBy)[0]; return news.filter(match(where)).sort((a, b) => b[k] - a[k]).slice(0, take); },
      count: async ({ where }) => news.filter(match(where)).length,
      findUnique: async ({ where }) => news.find((n) => n.id === where.id) || null,
      create: async ({ data }) => { const n = { id: `n${++seq}`, image: null, publishedAt: null, createdAt: new Date(Date.now() + seq), ...data }; news.push(n); return n; },
      update: async ({ where, data }) => Object.assign(news.find((n) => n.id === where.id), data),
      delete: async ({ where }) => news.splice(news.findIndex((n) => n.id === where.id), 1),
    } };
}

async function run(fn) {
  const prisma = fakePrisma(), app = express();
  app.use(cookieParser(), express.json());
  app.use("/api/news", createNewsRouter({ prisma, jwtSecret: SECRET }));
  app.use("/api/admin/news", createNewsAdminRouter({ prisma, jwtSecret: SECRET, admins: ["b@x.com"] }));
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const call = async (who, method, url, body) => {
    const res = await fetch(`http://localhost:${server.address().port}${url}`, { method, headers: { "content-type": "application/json", ...(who && { cookie: `funhost_token=${jwt.sign({ sub: who }, SECRET)}` }) }, body: body && JSON.stringify(body) });
    return { status: res.status, ...(await res.json()) };
  };
  try { await fn(call, prisma); } finally { server.close(); }
}
const item = { kind: "GAME", title: "Нова гра", text: "Спробуйте її на святі.", linkText: "До ігор", linkUrl: "#games" };

test("новини: чернетку ніхто не бачить, опубліковану ведучий бачить один раз", () => run(async (call, prisma) => {
  assert.equal((await call(null, "GET", "/api/news/unseen")).status, 401);
  const { status, news: [n] } = await call("boss", "POST", "/api/admin/news", item);
  assert.equal(status, 201);
  assert.equal((await call("host", "GET", "/api/news/unseen")).total, 0);
  assert.deepEqual((await call(null, "GET", "/api/news")).news, []);

  await call("boss", "POST", `/api/admin/news/${n.id}/publish`);
  assert.equal((await call(null, "GET", "/api/news")).news[0].kind, "GAME");
  assert.equal((await call("host", "GET", "/api/news/unseen")).items[0].id, n.id);
  await call("host", "POST", "/api/news/seen", { id: n.id });
  assert.equal((await call("host", "GET", "/api/news/unseen")).total, 0);

  const at = prisma.news[0].publishedAt;
  await call("boss", "PUT", `/api/admin/news/${n.id}`, { ...item, title: "Нова гра вже тут" });
  assert.equal(prisma.news[0].publishedAt, at, "виправлення тексту не показує вікно вдруге");

  // Хто зареєструвався після новини, вікна не бачить.
  Object.assign(prisma.users[0], { newsSeenAt: null, createdAt: new Date(at.getTime() + 1000) });
  assert.equal((await call("host", "GET", "/api/news/unseen")).total, 0);
}));

test("новини: показуємо все, що вийшло після останнього перегляду, і рахуємо решту", () => run(async (call, prisma) => {
  const day = (d) => new Date(Date.UTC(2026, 11, d));
  const add = (d) => prisma.news.push({ id: `d${d}`, title: `${d}`, text: "t", publishedAt: day(d), createdAt: day(d) });
  const unseen = async () => { const r = await call("host", "GET", "/api/news/unseen"); return [r.items.map((n) => n.id).join(), r.total]; };
  add(5); add(6); add(7);
  assert.deepEqual(await unseen(), ["d7,d6,d5", 3]);
  await call("host", "POST", "/api/news/seen", { id: "d7" });
  assert.deepEqual(await unseen(), ["", 0]);
  add(8);
  assert.deepEqual(await unseen(), ["d8", 1], "лише нове");
  await call("host", "POST", "/api/news/seen", { id: "d5" });
  assert.deepEqual(await unseen(), ["d8", 1], "старіша новина не повертає і не ховає інших");
  for (let d = 9; d < 34; d++) add(d);
  const r = await call("host", "GET", "/api/news/unseen");
  assert.deepEqual([r.items.length, r.total], [20, 26]);
}));

test("новини: керує лише адміністратор, а посилання веде тільки на сайт або https", () => run(async (call) => {
  assert.equal((await call("host", "POST", "/api/admin/news", item)).status, 403);
  assert.equal((await call(null, "GET", "/api/admin/news")).status, 401);
  const send = (over) => call("boss", "POST", "/api/admin/news", { ...item, ...over }).then((r) => r.status);
  for (const linkUrl of ["javascript:alert(1)", "http://x.com", "//x.com", "/\\x.com", "https://", "x"]) assert.equal(await send({ linkUrl }), 400, linkUrl);
  for (const linkUrl of ["https://t.me/x", "/games/loud-races/host.html", "#cabinet?tab=telegram"]) assert.equal(await send({ linkUrl }), 201, linkUrl);
  assert.equal(await send({ title: " " }), 400);
  for (const kind of [undefined, "OTHER"]) assert.equal(await send({ kind }), 400, "мітка обовʼязкова");
  assert.equal(await send({ linkText: "" }), 400, "посилання без напису");
  assert.equal(await send({ linkText: "", linkUrl: "" }), 201);
  assert.equal((await call("boss", "DELETE", "/api/admin/news/none")).status, 404);
}));

test("перші новини: картинка є на сайті", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../prisma/migrations/20261225000500_site_news/migration.sql"), "utf8");
  const images = [...sql.matchAll(/'(\/news\/[^']+)'/g)];
  assert.ok(images.length);
  for (const [, image] of images) assert.ok(fs.existsSync(path.join(__dirname, "../../frontend/public", image)), image);
});
