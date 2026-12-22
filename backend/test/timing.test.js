const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { TEMPLATES, templateDays, updateSchema } = require("../src/lib/timing");
const catalog = require("../src/modules/catalog/games.json").map((g) => g.id);

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;

function fakePrisma() {
  let seq = 0;
  const month = { status: "ACTIVE", startsAt: new Date(0), endsAt: new Date(Date.now() + 1e9), plan: { interval: "MONTH" } };
  const db = { users: ["u1", "u2", "u3"].map((id) => ({ id, email: `${id}@x.com`, name: id, status: "ACTIVE", emailVerifiedAt: new Date(), hostPage: null })), subs: [{ userId: "u1", ...month }, { userId: "u2", ...month }], items: [] };
  const match = (row, w) => Object.entries(w).every(([k, v]) => (k === "OR" ? v.some((x) => match(row, x)) : row[k] === v));
  const apply = (t, data) => { for (const [k, v] of Object.entries(data)) t[k] = v && v.increment ? t[k] + v.increment : v; };
  return { db,
    user: { findUnique: async ({ where }) => db.users.find((u) => u.id === where.id) ?? null },
    subscription: { findMany: async ({ where }) => db.subs.filter((s) => s.userId === where.userId) },
    timing: {
      findMany: async ({ where }) => db.items.filter((t) => match(t, where)).sort((a, b) => a.date.localeCompare(b.date)),
      findFirst: async ({ where }) => { const t = db.items.find((x) => match(x, where)); return t ? { ...t, user: db.users.find((u) => u.id === t.userId) } : null; },
      count: async ({ where }) => db.items.filter((t) => match(t, where)).length,
      create: async ({ data }) => { const t = { id: `t${++seq}`, version: 1, ...data }; db.items.push(t); return t; },
      updateMany: async ({ where, data }) => { const l = db.items.filter((t) => match(t, where)); l.forEach((t) => apply(t, data)); return { count: l.length }; },
      deleteMany: async ({ where }) => { const n = db.items.length; db.items = db.items.filter((t) => !match(t, where)); return { count: n - db.items.length }; },
    },
  };
}

test("timing templates are valid and use real games", () => {
  const ok = (d) => updateSchema.safeParse({ date: "2027-02-28", endDate: "2027-02-28", format: "other", version: 1, ...d }).success;
  for (const format of Object.keys(TEMPLATES)) {
    const days = templateDays(format, 2);
    assert.equal(ok({ endDate: "2027-03-01", format, days }), true, format);
    for (const i of days.flatMap((d) => d.blocks).flatMap((b) => b.items)) if (i.game) assert.ok(catalog.includes(i.game), i.game);
  }
  const one = templateDays("other", 1);
  assert.equal(ok({ days: one }), true);
  assert.equal(ok({ date: "2027-02-30", days: one }), false, "такої дати немає");
  assert.equal(ok({ endDate: "2027-03-01", days: one }), false, "днів має бути стільки, скільки дат");
  assert.equal(ok({ endDate: "2027-02-27", days: one }), false);
});

test("timings API: owner CRUD, three links, conflicts, freeze", async () => {
  const prisma = fakePrisma();
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", admins: [] });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const call = async (path, who, method = "GET", data) => {
    const headers = who ? { cookie: cookie(who) } : {}; if (data) headers["content-type"] = "application/json";
    const res = await fetch(`http://localhost:${server.address().port}/api/timings${path}`, { method, headers, body: data && JSON.stringify(data) });
    const text = await res.text(); return { status: res.status, text, json: JSON.parse(text || "{}") };
  };
  const link = (t) => `/shared/${t}`;
  try {
    assert.equal((await call("/", null)).status, 401);
    assert.equal((await call("/", "u3")).json.code, "payment");
    assert.equal((await call("/", "u1", "POST", { date: "bad", format: "wedding" })).status, 400);
    assert.match((await call("/", "u1", "POST", { date: "20026-09-12", format: "wedding" })).json.error, /рік/);
    const own = (await call("/", "u1", "POST", { date: "2028-01-05", format: "other", formatName: "Хрестини" })).json.timing;
    assert.deepEqual([own.formatName, own.endDate], ["Хрестини", "2028-01-05"], "останній день не обов'язковий");
    assert.equal((await call(link(own.links.client))).json.timing.formatName, "Хрестини"); await call(`/${own.id}`, "u1", "DELETE");
    const made = await call("/", "u1", "POST", { date: "2027-09-12", format: "wedding", city: "Львів" });
    assert.equal(made.status, 201);
    const t = made.json.timing;
    assert.equal(t.days.length, 1); assert.equal(t.endDate, t.date); assert.equal(new Set(Object.values(t.links)).size, 3);
    assert.equal((await call(`/${t.id}`, "u2")).status, 404, "чужий таймінг");
    assert.equal((await call(`/${t.id}`, "u2", "DELETE")).status, 404);
    assert.equal("links" in (await call("/", "u1")).json.timings[0], false);

    const client = await call(link(t.links.client)), dj = await call(link(t.links.dj)), edit = await call(link(t.links.edit));
    assert.deepEqual([client.json.role, dj.json.role, edit.json.role], ["client", "dj", "edit"]);
    assert.doesNotMatch(client.text, /Трек для виходу/); assert.match(dj.text, /Трек для виходу/);
    for (const r of [client, dj, edit]) for (const token of Object.values(t.links)) assert.equal(r.text.includes(token), false, "посилання не видають одне одного");

    const { links: _l, id: _i, ...body } = t;
    // Особиста примітка власника: не видно нікому й не губиться, коли зберігає співведучий.
    body.days[0].blocks[0].items[0].me = "СЮРПРИЗ"; body.myNote = "МОЄ";
    assert.equal((await call(`/${t.id}`, "u1", "PUT", body)).json.version, 2);
    for (const token of Object.values(t.links)) assert.doesNotMatch((await call(link(token))).text, /СЮРПРИЗ|МОЄ/);
    const theirs = (await call(link(t.links.edit))).json.timing;
    theirs.days[0].blocks.reverse();
    assert.equal((await call(link(t.links.edit), null, "PUT", theirs)).json.version, 3);
    const after = (await call(`/${t.id}`, "u1")).json.timing;
    assert.equal(after.myNote, "МОЄ"); assert.equal(after.days[0].blocks.at(-1).items[0].me, "СЮРПРИЗ");
    Object.assign(body, { version: 3 });
    assert.equal((await call(link(t.links.client), null, "PUT", body)).status, 403);
    assert.equal((await call(link(t.links.dj), null, "PUT", body)).status, 403);
    assert.equal((await call(link(t.links.edit), null, "PUT", { ...body, city: "Київ" })).json.version, 4);
    const clash = await call(`/${t.id}`, "u1", "PUT", { ...body, city: "Одеса" });
    assert.equal(clash.status, 409); assert.equal(clash.json.timing.city, "Київ");
    assert.equal((await call(`/${t.id}`, "u1", "PUT", { ...body, city: "Одеса", version: 4 })).json.version, 5);

    const copy = await call("/", "u1", "POST", { date: "2027-10-01", endDate: "2027-10-02", format: "wedding", base: t.id, start: 840 });
    assert.deepEqual(copy.json.timing.days.map((d) => d.blocks.length), [t.days[0].blocks.length, 0]); assert.equal(copy.json.timing.days[0].blocks[0].start, 840); assert.notEqual(copy.json.timing.links.edit, t.links.edit);
    assert.equal((await call("/", "u2", "POST", { date: "2027-10-01", format: "wedding", base: t.id })).status, 404, "копіювати можна лише своє");

    const fresh = (await call(`/${t.id}/links/edit`, "u1", "POST")).json.token;
    assert.equal((await call(link(t.links.edit))).status, 404); assert.equal((await call(link(fresh))).json.role, "edit");
    assert.equal((await call(`/${t.id}/links/constructor`, "u1", "POST")).status, 404);

    prisma.db.subs[0].endsAt = new Date(1);
    assert.equal((await call(link(t.links.client))).json.code, "frozen"); assert.equal((await call(link(fresh), null, "PUT", { ...body, version: 5 })).status, 403);
    assert.equal(prisma.db.items.length, 2);
    prisma.db.subs[0].endsAt = new Date(Date.now() + 1e9);
    assert.equal((await call(link(t.links.client))).json.timing.city, "Одеса");
    assert.equal((await call(link("pryklad"))).json.role, "sample"); assert.equal((await call(link("nema"))).status, 404);
    assert.equal((await call(`/${t.id}`, "u1", "DELETE")).status, 200);
  } finally { server.close(); }
});
