const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const game = require("../src/games/ceremony/game");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;
const JPEG = "data:image/jpeg;base64," + Buffer.alloc(300, 1).toString("base64");

function fakePrisma() {
  let seq = 0;
  const db = { users: [{ id: "u1", status: "ACTIVE", emailVerifiedAt: new Date() }, { id: "u2", status: "ACTIVE", emailVerifiedAt: new Date() }], items: [] };
  const match = (row, w = {}) => Object.entries(w).every(([k, v]) => row[k] === v);
  return {
    db,
    user: { findUnique: async ({ where }) => db.users.find((u) => match(u, where)) ?? null },
    ceremony: {
      findMany: async ({ where }) => db.items.filter((c) => match(c, where)),
      findFirst: async ({ where }) => db.items.find((c) => match(c, where)) ?? null,
      count: async ({ where }) => db.items.filter((c) => match(c, where)).length,
      create: async ({ data }) => { const c = { id: `c${++seq}`, updatedAt: new Date(), ...data }; db.items.push(c); return c; },
      update: async ({ where, data }) => Object.assign(db.items.find((c) => c.id === where.id), data),
      delete: async ({ where }) => { db.items = db.items.filter((c) => c.id !== where.id); },
    },
  };
}
const body = (extra = {}) => ({
  title: "Новий рік 2027", theme: "newyear", style: {},
  nominations: [{ title: "Душа компанії", desc: "Без кого не починається свято", nominees: [{ name: "Ольга", role: "бухгалтерія", photo: JPEG }, { name: "Ігор" }], winner: 0 }],
  ...extra,
});

test("ceremony API: owner-only CRUD with validation", async () => {
  const prisma = fakePrisma();
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", admins: [] });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://localhost:${server.address().port}/api/ceremonies`;
  const call = async (path, who, { method = "GET", data } = {}) => {
    const headers = who ? { cookie: cookie(who) } : {}; if (data) headers["content-type"] = "application/json";
    const res = await fetch(base + path, { method, headers, body: data ? JSON.stringify(data) : undefined });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  try {
    assert.equal((await call("/", null)).status, 401);
    const c = await call("/", "u1", { method: "POST", data: body() });
    assert.equal(c.status, 201);
    const id = c.json.ceremony.id;
    assert.equal((await call("/", "u1")).json.ceremonies[0].count, 1);
    assert.equal((await call("/", "u2")).json.ceremonies.length, 0);
    assert.equal((await call("/" + id, "u2")).status, 404, "чужу церемонію не видно");
    assert.equal((await call("/" + id, "u1")).json.ceremony.nominations[0].nominees[0].photo, JPEG);
    assert.equal((await call("/", "u1", { method: "POST", data: body({ nominations: [] }) })).status, 400);
    assert.equal((await call("/", "u1", { method: "POST", data: body({ nominations: [{ title: "А", nominees: [{ name: "Б", photo: "data:image/png;base64,AAAA" }] }] }) })).status, 400, "лише JPEG");
    assert.equal((await call("/", "u1", { method: "POST", data: body({ nominations: [{ title: "А", nominees: [{ name: "Б" }], winner: 3 }] }) })).status, 400, "переможець у межах списку");
    assert.equal((await call("/" + id, "u1", { method: "PUT", data: body({ title: "Нова назва" }) })).json.ceremony.title, "Нова назва");
    assert.equal((await call("/" + id, "u2", { method: "DELETE" })).status, 404);
    assert.equal((await call("/" + id, "u1", { method: "DELETE" })).status, 200);
  } finally { server.close(); }
});

test("ceremony game: launch needs a winner in every nomination", async () => {
  const prisma = fakePrisma();
  const services = { prisma };
  const mk = (winner) => prisma.ceremony.create({ data: { userId: "u1", title: "T", theme: "premium", style: {}, nominations: [{ title: "А", nominees: [{ name: "Б" }], winner }] } });
  const bad = await mk(null), ok = await mk(0);
  assert.match((await game.prepare({ ceremony: bad.id }, "u1", services)).error, /переможець/);
  assert.match((await game.prepare({ ceremony: ok.id }, "u2", services)).error, /не знайдено/);
  assert.deepEqual(await game.prepare({ ceremony: ok.id }, "u1", services), {});
});
