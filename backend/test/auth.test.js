const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");

// Minimal in-memory stand-in for the Prisma calls used by the auth routes.
function createFakePrisma() {
  const users = [];
  const tokens = [];
  let seq = 0;
  const match = (row, where) => Object.entries(where).every(([k, v]) => row[k] === v);
  return {
    users, tokens,
    user: {
      findUnique: async ({ where }) => users.find((u) => match(u, where)) ?? null,
      create: async ({ data }) => { const u = { id: `u${++seq}`, emailVerifiedAt: null, ...data }; users.push(u); return u; },
      update: async ({ where, data }) => Object.assign(users.find((u) => match(u, where)), data),
    },
    subscription: { findMany: async () => [] },
    trialUsage: { findUnique: async () => null },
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
    sendVerification: async (to, name, token) => { sent.push({ kind: "verify", to, name, token }); },
    sendPasswordReset: async (to, name, token) => { sent.push({ kind: "reset", to, name, token }); },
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
  return { prisma, sent, call, close: () => server.close() };
}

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
    assert.equal(sent.length, 1);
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
