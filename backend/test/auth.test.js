const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");

// Minimal in-memory stand-in for the Prisma calls used by the auth routes.
function createFakePrisma() {
  const users = [];
  const tokens = [];
  const devices = [];
  let seq = 0;
  const prismaLogs = [];
  const match = (row, where) => Object.entries(where).every(([k, v]) => row[k] === v);
  return {
    users, tokens,
    user: {
      findUnique: async ({ where }) => users.find((u) => match(u, where)) ?? null,
      create: async ({ data }) => { const u = { id: `u${++seq}`, emailVerifiedAt: null, ...data }; users.push(u); return u; },
      update: async ({ where, data }) => Object.assign(users.find((u) => match(u, where)), data),
    },
    logs: prismaLogs,
    auditLog: {
      findMany: async ({ where }) => prismaLogs.filter((l) => l.userId === where.userId && l.action === where.action).reverse(),
      create: async ({ data }) => { prismaLogs.push({ id: "l" + (++seq), createdAt: new Date(), ...data }); return data; },
    },
    subscription: { findMany: async () => [] },
    promoRedemption: { findMany: async () => [] },
    trialUsage: { findUnique: async () => null },
    devices,
    device: {
      findUnique: async ({ where }) => devices.find((d) => match(d, where)) ?? null,
      findMany: async ({ where: { userId } }) => devices.filter((d) => d.userId === userId && d.status === "ACTIVE"),
      upsert: async ({ where, update, create }) => { const d = devices.find((x) => match(x, where)); if (d) return Object.assign(d, update); devices.push({ id: `d${++seq}`, status: "ACTIVE", ...create }); return devices.at(-1); },
      updateMany: async ({ where, data }) => { devices.filter((d) => match(d, where)).forEach((d) => Object.assign(d, data)); },
    },
    emailToken: {
      create: async ({ data }) => { const t = { id: `t${++seq}`, usedAt: null, ...data }; tokens.push(t); return t; },
      findUnique: async ({ where }) => tokens.find((t) => match(t, where)) ?? null,
      updateMany: async ({ where, data }) => {
        const hit = tokens.filter((t) => match(t, where));
        hit.forEach((t) => Object.assign(t, data));
        return { count: hit.length };
      },
    },
  };
}

async function start() {
  const prisma = createFakePrisma();
  const sent = [];
  const mailer = {
    sendVerification: async (to, name, token, plan) => { sent.push({ kind: "verify", to, name, token, plan }); },
    sendPasswordReset: async (to, name, token, plan) => { sent.push({ kind: "reset", to, name, token, plan }); },
    sendPasswordChanged: async (to) => { sent.push({ kind: "pwchanged", to }); },
    sendEmailChangeConfirm: async (to, name, token) => { sent.push({ kind: "emailconfirm", to, token }); },
    sendEmailChangeNotice: async (to, name, next, done) => { sent.push({ kind: done ? "emaildone" : "emailreq", to, next }); },
  };
  const app = createApp({ prisma, mailer, jwtSecret: "x".repeat(40), frontendUrl: "http://localhost:5173" });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (path, body, { method = body ? "POST" : "GET", cookie } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json, setCookie: res.headers.get("set-cookie") };
  };
  return { prisma, sent, call, logs: prisma.logs, close: () => server.close() };
}

test("opening pages does not use up the sign-in limit, password guessing does", async () => {
  const { call, close } = await start();
  try {
    for (let i = 0; i < 60; i++) assert.equal((await call("/auth/me")).status, 401);
    const wrong = { email: "nobody@example.com", password: "wrong-password" };
    assert.equal((await call("/auth/login", wrong)).status, 401, "вхід працює після 60 відкритих сторінок");
    for (let i = 0; i < 49; i++) await call("/auth/login", { email: "" });
    assert.equal((await call("/auth/login", wrong)).status, 429, "перебір паролів і далі обмежено");
  } finally { close(); }
});

test("full flow: register, verify email, login, me, logout", async () => {
  const { prisma, sent, call, close } = await start();
  try {
    const reg = await call("/auth/register", { name: "  Артем ", email: "Artem@Example.com", password: "supersecret1" });
    assert.equal(reg.status, 201);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, "artem@example.com");
    assert.equal(prisma.users[0].name, "Артем");
    assert.notEqual(prisma.users[0].passwordHash, "supersecret1");
    // Only the hash of the token is stored.
    assert.notEqual(prisma.tokens[0].tokenHash, sent[0].token);

    const early = await call("/auth/login", { email: "artem@example.com", password: "supersecret1" });
    assert.equal(early.status, 403);
    assert.equal(early.json.code, "EMAIL_NOT_VERIFIED");

    const bad = await call("/auth/verify-email", { token: "not-a-real-token-123" });
    assert.equal(bad.status, 400);

    const ver = await call("/auth/verify-email", { token: sent[0].token });
    assert.equal(ver.status, 200);
    const again = await call("/auth/verify-email", { token: sent[0].token });
    assert.equal(again.status, 400, "token must be single-use");

    const wrong = await call("/auth/login", { email: "artem@example.com", password: "wrong-password" });
    assert.equal(wrong.status, 401);

    const login = await call("/auth/login", { email: "artem@example.com", password: "supersecret1" });
    assert.equal(login.status, 200);
    assert.equal(login.json.user.emailVerified, true);
    assert.match(login.setCookie, /funhost_token=.+HttpOnly/i);
    assert.equal(JSON.stringify(login.json).includes("passwordHash"), false);
    const cookie = login.setCookie.split(";")[0];

    const me = await call("/auth/me", null, { cookie });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, "artem@example.com");
    assert.equal((await call("/auth/me")).status, 401);

    const renamed = await call("/auth/me", { name: "  Нове ім’я " }, { method: "PATCH", cookie });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.json.user.name, "Нове ім’я");
    assert.equal((await call("/auth/me", { name: "" }, { method: "PATCH", cookie })).status, 400);
    assert.equal((await call("/auth/me", { name: "Хакер" }, { method: "PATCH" })).status, 401);

    const out = await call("/auth/logout", {}, { cookie });
    assert.equal(out.status, 200);
  } finally { close(); }
});

test("register validates input and does not reveal existing accounts", async () => {
  const { sent, call, close } = await start();
  try {
    assert.equal((await call("/auth/register", { name: "A", email: "nope", password: "supersecret1" })).status, 400);
    assert.equal((await call("/auth/register", { name: "A", email: "a@b.com", password: "short" })).status, 400);
    assert.equal((await call("/auth/register", { name: "", email: "a@b.com", password: "supersecret1" })).status, 400);
    const first = await call("/auth/register", { name: "A", email: "a@b.com", password: "supersecret1" });
    const second = await call("/auth/register", { name: "A", email: "a@b.com", password: "supersecret1" });
    assert.equal(first.status, 201);
    assert.deepEqual(second.json, first.json);
    assert.equal(sent.length, 2, "пошту ще не підтверджено: лист надсилаємо знову");
  } finally { close(); }
});

test("обірвана реєстрація: повторна спроба надсилає новий лист, а після підтвердження вже ні", async () => {
  const { prisma, sent, call, close } = await start();
  try {
    const form = { name: "Таня", email: "t@example.com", password: "supersecret1" };
    const create = prisma.emailToken.create;
    prisma.emailToken.create = async () => { throw new Error("Query read timeout"); };
    const cut = await call("/auth/register", form);
    assert.equal(cut.status, 503, "база мовчить: відповідь тимчасова, а не «помилка сервера»");
    assert.equal(sent.length, 0);
    prisma.emailToken.create = create;
    assert.equal((await call("/auth/register", form)).status, 201);
    assert.equal(prisma.users.length, 1);
    assert.equal(sent.length, 1);
    assert.equal((await call("/auth/verify-email", { token: sent[0].token })).status, 200);
    assert.equal((await call("/auth/register", form)).status, 201);
    assert.equal(sent.length, 1);
  } finally { close(); }
});

test("тариф із кнопки «Оплатити» доходить до листів, невідомий відкидається", async () => {
  const { sent, call, close } = await start();
  try {
    await call("/auth/register", { name: "A", email: "a@b.com", password: "supersecret1", plan: "WEEK" });
    await call("/auth/resend-verification", { email: "a@b.com", plan: "WEEK" });
    await call("/auth/forgot-password", { email: "a@b.com", plan: "WEEK" });
    assert.deepEqual(sent.map((m) => [m.kind, m.plan]), [["verify", "WEEK"], ["verify", "WEEK"], ["reset", "WEEK"]]);
    const odd = await call("/auth/register", { name: "B", email: "b@b.com", password: "supersecret1", plan: "https://evil.example" });
    assert.equal(odd.status, 201);
    assert.equal(sent.at(-1).plan, undefined);
  } finally { close(); }
});

test("forgot and reset password", async () => {
  const { sent, call, close } = await start();
  try {
    await call("/auth/register", { name: "A", email: "a@b.com", password: "supersecret1" });
    const unknown = await call("/auth/forgot-password", { email: "ghost@b.com" });
    assert.equal(unknown.status, 200);
    assert.equal(sent.filter((m) => m.kind === "reset").length, 0);

    await call("/auth/forgot-password", { email: "a@b.com" });
    const reset = sent.find((m) => m.kind === "reset");
    assert.ok(reset);
    assert.equal((await call("/auth/reset-password", { token: reset.token, password: "short" })).status, 400);
    assert.equal((await call("/auth/reset-password", { token: reset.token, password: "brandnewpass1" })).status, 200);
    assert.equal((await call("/auth/reset-password", { token: reset.token, password: "brandnewpass2" })).status, 400);

    assert.equal((await call("/auth/login", { email: "a@b.com", password: "supersecret1" })).status, 401);
    assert.equal((await call("/auth/login", { email: "a@b.com", password: "brandnewpass1" })).status, 200);
  } finally { close(); }
});

test("verification token of the wrong type is rejected", async () => {
  const { sent, call, close } = await start();
  try {
    await call("/auth/register", { name: "A", email: "a@b.com", password: "supersecret1" });
    const res = await call("/auth/reset-password", { token: sent[0].token, password: "brandnewpass1" });
    assert.equal(res.status, 400);
  } finally { close(); }
});

test("cabinet: change password, change email with notice to old address, purchases and sessions history", async () => {
  const { prisma, sent, call, logs, close } = await start();
  try {
    await call("/auth/register", { name: "Іра", email: "ira@example.com", password: "supersecret1" });
    await call("/auth/verify-email", { token: sent[0].token });
    const login = await call("/auth/login", { email: "ira@example.com", password: "supersecret1" });
    const cookie = login.setCookie.split(";")[0];
    const uid = prisma.users[0].id;

    // пароль
    assert.equal((await call("/auth/change-password", { currentPassword: "nope-nope", newPassword: "brandnewpass1" }, { cookie })).status, 400);
    assert.equal((await call("/auth/change-password", { currentPassword: "supersecret1", newPassword: "supersecret1" }, { cookie })).status, 400);
    assert.equal((await call("/auth/change-password", { currentPassword: "supersecret1", newPassword: "brandnewpass1" }, { cookie })).status, 200);
    assert.ok(sent.some((m) => m.kind === "pwchanged" && m.to === "ira@example.com"));
    assert.equal((await call("/auth/login", { email: "ira@example.com", password: "supersecret1" })).status, 401);
    assert.equal((await call("/auth/login", { email: "ira@example.com", password: "brandnewpass1" })).status, 200);

    // пошта: потрібен пароль; лист підтвердження на нову, сповіщення на стару
    assert.equal((await call("/auth/change-email", { newEmail: "new@example.com", password: "wrong-pass" }, { cookie })).status, 400);
    const before = sent.length;
    assert.equal((await call("/auth/change-email", { newEmail: "New@Example.com", password: "brandnewpass1" }, { cookie })).status, 200);
    const req = sent.slice(before);
    const confirm = req.find((m) => m.kind === "emailconfirm");
    assert.equal(confirm.to, "new@example.com");
    assert.ok(req.some((m) => m.kind === "emailreq" && m.to === "ira@example.com" && m.next === "new@example.com"));
    assert.equal(prisma.users[0].email, "ira@example.com", "пошта не змінюється до підтвердження");
    assert.equal((await call("/auth/confirm-email-change", { token: "garbage-token-value" })).status, 400);
    assert.equal((await call("/auth/confirm-email-change", { token: confirm.token })).status, 200);
    assert.equal(prisma.users[0].email, "new@example.com");
    assert.ok(sent.some((m) => m.kind === "emaildone" && m.to === "ira@example.com"));
    assert.equal((await call("/auth/confirm-email-change", { token: confirm.token })).status, 400, "посилання одноразове");

    // покупки й сесії
    logs.push({ id: "g1", userId: uid, action: "admin.grant", metadata: { kind: "MONTH" }, createdAt: new Date("2026-12-21T00:04:00Z") });
    logs.push({ id: "s1", userId: uid, action: "game.room_created", metadata: { game: "loud-races", demo: false, room: "111111" }, createdAt: new Date(Date.now() - 60000) });
    logs.push({ id: "r0", userId: uid, action: "game.race_finished", metadata: { game: "loud-races", players: 5 }, createdAt: new Date() });
    logs.push({ id: "r1", userId: uid, action: "game.race_finished", metadata: { game: "loud-races", room: "111111", sec: 52, players: 20 }, createdAt: new Date() });
    logs.push({ id: "r2", userId: uid, action: "game.race_finished", metadata: { game: "loud-races", room: "111111", sec: 61, players: 18 }, createdAt: new Date() });
    const login2 = await call("/auth/login", { email: "new@example.com", password: "brandnewpass1" }, { cookie });
    const c2 = login2.setCookie.split(";")[0];
    const pur = await call("/auth/purchases", null, { cookie: c2 });
    assert.equal(pur.json.purchases.length, 1);
    assert.equal(pur.json.purchases[0].kind, "MONTH");
    assert.equal(pur.json.purchases[0].priceUah, 749);
    const ses = await call("/auth/sessions", null, { cookie: c2 });
    assert.equal(ses.json.sessions[0].game, "Гучні перегони");
    assert.deepEqual(ses.json.sessions[0].races, [{ sec: 52, players: 20 }, { sec: 61, players: 18 }], "заїзди по порядку, старі записи без часу пропущено");
  } finally { close(); }
});

test("two devices: the third sign-in asks where to sign out, a new password signs out the rest", async () => {
  const { prisma, sent, call, close } = await start();
  try {
    await call("/auth/register", { name: "Іра", email: "ira@example.com", password: "supersecret1" });
    await call("/auth/verify-email", { token: sent[0].token });
    const login = (extra, cookie) => call("/auth/login", { email: "ira@example.com", password: "supersecret1", ...extra }, { cookie });
    const ck = (r) => r.setCookie.split(";")[0];
    const me = async (cookie) => (await call("/auth/me", null, { cookie })).status;

    const a = ck(await login()), b = ck(await login());
    assert.equal((await login({}, b)).status, 200, "повторний вхід у тому самому браузері не рахується новим пристроєм");
    assert.equal(await me(b), 401, "старий cookie цього браузера вже не чинний");

    const third = await login();
    assert.equal(third.status, 409);
    assert.equal(third.json.code, "DEVICE_LIMIT");
    assert.equal(third.setCookie, null);
    assert.equal(third.json.devices.length, 2);
    assert.equal(JSON.stringify(third.json).includes("tokenHash"), false);
    assert.equal((await login({ password: "wrong-password" })).status, 401, "список пристроїв бачить лише той, хто знає пароль");
    assert.equal((await login({ replace: "чужий-id" })).status, 409);

    const c = ck(await login({ replace: prisma.devices[0].id }));
    assert.equal(await me(a), 401, "вибраний пристрій вийшов");
    assert.equal(await me(c), 200);

    assert.equal(prisma.devices.filter((d) => d.status === "ACTIVE").length, 2);
    assert.equal((await call("/auth/change-password", { currentPassword: "supersecret1", newPassword: "brandnewpass1" }, { cookie: c })).status, 200);
    assert.equal(await me(c), 200);
    assert.equal(prisma.devices.filter((d) => d.status === "ACTIVE").length, 1);

    await call("/auth/forgot-password", { email: "ira@example.com" });
    await call("/auth/reset-password", { token: sent.at(-1).token, password: "brandnewpass2" });
    assert.equal(await me(c), 401, "відновлення пароля виводить усіх");
  } finally { close(); }
});
