const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");
const { createApp } = require("../src/app");
const { attachGame } = require("../src/games/engine");
const game = require("../src/games/evening-quiz/game");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;

function fakePrisma() {
  let seq = 0;
  const db = { users: [{ id: "u1", name: "Аня", email: "a@x.com", status: "ACTIVE", emailVerifiedAt: new Date() }, { id: "u2", name: "Богдан", email: "b@x.com", status: "ACTIVE", emailVerifiedAt: null }, { id: "boss", name: "Адмін", email: "boss@x.com", status: "ACTIVE", emailVerifiedAt: new Date() }], quizzes: [], images: [] };
  const match = (row, w = {}) => Object.entries(w).every(([k, v]) => (v && typeof v === "object" && "contains" in v ? String(row[k]).toLowerCase().includes(v.contains.toLowerCase()) : v && typeof v === "object" && "in" in v ? v.in.includes(row[k]) : v && typeof v === "object" && "notIn" in v ? !v.notIn.includes(row[k]) : row[k] === v));
  return {
    db,
    user: { findUnique: async ({ where }) => db.users.find((u) => match(u, where)) ?? null },
    quiz: {
      findMany: async ({ where }) => db.quizzes.filter((q) => match(q, where)).map((q) => ({ ...q, user: { name: db.users.find((u) => u.id === q.userId)?.name } })),
      findUnique: async ({ where }) => db.quizzes.find((q) => q.id === where.id) ?? null,
      findFirst: async ({ where }) => db.quizzes.find((q) => match(q, where)) ?? null,
      count: async ({ where }) => db.quizzes.filter((q) => match(q, where)).length,
      create: async ({ data }) => { const q = { id: `q${++seq}`, updatedAt: new Date(), ...data }; db.quizzes.push(q); return q; },
      update: async ({ where, data }) => Object.assign(db.quizzes.find((q) => q.id === where.id), data),
      delete: async ({ where }) => { db.quizzes = db.quizzes.filter((q) => q.id !== where.id); db.images = db.images.filter((i) => i.quizId !== where.id); },
    },
    quizImage: {
      findMany: async ({ where }) => db.images.filter((i) => match(i, where)),
      findUnique: async ({ where }) => { const i = db.images.find((x) => x.id === where.id); return i ? { ...i, quiz: { userId: db.quizzes.find((q) => q.id === i.quizId).userId } } : null; },
      count: async ({ where }) => db.images.filter((i) => match(i, where)).length,
      create: async ({ data }) => { const i = { id: `i${++seq}`, ...data }; db.images.push(i); return i; },
      deleteMany: async ({ where }) => { db.images = db.images.filter((i) => !match(i, where)); },
    },
  };
}

const quizBody = (extra = {}) => ({
  title: "Корпоратив", caption: "Новий рік", theme: "party", answerSeconds: 10, style: { countdown: 0 },
  questions: [
    { text: "Скільки днів у високосному році?", options: ["365", "366", "364", "367"], correct: 1 },
    { text: "Усе правильно?", options: ["так", "так", "так", "так"], correct: 0, allCorrect: true },
  ],
  ...extra,
});

async function startApi() {
  const prisma = fakePrisma();
  prisma.auditLog = { create: async () => ({}) };
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://localhost:5173", admins: ["boss@x.com"] });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const root = `http://localhost:${server.address().port}/api`;
  const base = `${root}/quizzes`;
  const call = async (path, who, { method = "GET", body, raw, type } = {}) => {
    const headers = who ? { cookie: cookie(who) } : {};
    let payload;
    if (raw) { headers["content-type"] = type || "image/jpeg"; payload = raw; } else if (body) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch((path.startsWith("ADMIN") ? root + path.slice(5) : base + path), { method, headers, body: payload });
    const ct = res.headers.get("content-type") || "";
    return { status: res.status, json: ct.includes("json") ? await res.json() : null, res };
  };
  return { prisma, call, close: () => server.close() };
}

test("quiz API: owner-only CRUD with validation", async () => {
  const { call, close } = await startApi();
  try {
    assert.equal((await call("/", null)).status, 401);
    const created = await call("/", "u1", { method: "POST", body: quizBody() });
    assert.equal(created.status, 201);
    const id = created.json.quiz.id;
    assert.equal(created.json.quiz.questions.length, 2);

    assert.equal((await call("/", "u1")).json.quizzes[0].count, 2);
    assert.equal((await call("/", "u2")).json.quizzes.length, 0, "чужі вікторини не видно");
    assert.equal((await call(`/${id}`, "u2")).status, 404);
    assert.equal((await call(`/${id}`, "u2", { method: "PUT", body: quizBody() })).status, 404);
    assert.equal((await call(`/${id}`, "u2", { method: "DELETE" })).status, 404);

    const bad = [
      quizBody({ title: "" }), quizBody({ theme: "x" }), quizBody({ answerSeconds: 7 }), quizBody({ questions: [] }),
      quizBody({ questions: [{ text: "?", options: ["a"], correct: 0 }] }),
      quizBody({ questions: [{ text: "?", options: ["a", "b", "c", "d"], correct: 5 }] }),
      quizBody({ questions: Array.from({ length: 21 }, () => ({ text: "?", options: ["a", "b", "c", "d"], correct: 0 })) }),
    ];
    for (const b of bad) assert.equal((await call(`/${id}`, "u1", { method: "PUT", body: b })).status, 400);

    const upd = await call(`/${id}`, "u1", { method: "PUT", body: quizBody({ title: "Нова" }) });
    assert.equal(upd.json.quiz.title, "Нова");
    assert.equal((await call(`/${id}`, "u1", { method: "DELETE" })).status, 200);
    assert.equal((await call(`/${id}`, "u1")).status, 404);
  } finally { close(); }
});

test("quiz images: upload, attach, owner-only access, cleanup", async () => {
  const { call, close, prisma } = await startApi();
  try {
    const id = (await call("/", "u1", { method: "POST", body: quizBody() })).json.quiz.id;
    const png = Buffer.from("89504e470d0a1a0a", "hex");
    assert.equal((await call(`/${id}/images`, "u2", { method: "POST", raw: png, type: "image/png" })).status, 404);
    assert.equal((await call(`/${id}/images`, "u1", { method: "POST", raw: Buffer.from("x"), type: "text/html" })).status, 400);
    assert.equal((await call(`/${id}/images`, "u1", { method: "POST", raw: Buffer.alloc(400 * 1024, 1), type: "image/jpeg" })).status, 413);
    const up = await call(`/${id}/images`, "u1", { method: "POST", raw: png, type: "image/png" });
    assert.equal(up.status, 201);
    const imageId = up.json.imageId;

    const q = quizBody(); q.questions[0].imageId = imageId;
    assert.equal((await call(`/${id}`, "u1", { method: "PUT", body: q })).status, 200);
    const got = await call(`/images/${imageId}`, "u1");
    assert.equal(got.status, 200);
    assert.equal(got.res.headers.get("content-type"), "image/png");
    assert.equal((await call(`/images/${imageId}`, "u2")).status, 404);

    const q2 = quizBody(); q2.questions[0].imageId = "nope";
    assert.equal((await call(`/${id}`, "u1", { method: "PUT", body: q2 })).status, 400);
    await call(`/${id}`, "u1", { method: "PUT", body: quizBody() });
    assert.equal(prisma.db.images.length, 0, "невикористана картинка видалена");
  } finally { close(); }
});

// ---- гра ----
function open(port, ck) {
  const ws = new WebSocket(`ws://localhost:${port}/ws/evening-quiz`, { headers: ck ? { cookie: ck } : {} });
  const queue = [], waiting = [];
  ws.on("message", (d) => { const m = JSON.parse(d); const i = waiting.findIndex((w) => w.pred(m)); if (i >= 0) waiting.splice(i, 1)[0].resolve(m); else queue.push(m); });
  return {
    ws, ready: new Promise((res, rej) => { ws.on("open", res); ws.on("error", rej); }),
    send: (o) => ws.send(JSON.stringify(o)),
    wait(pred, ms = 4000) {
      const i = queue.findIndex(pred); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((res, rej) => { waiting.push({ pred, resolve: res }); setTimeout(() => rej(new Error("timeout")), ms).unref(); });
    },
    drain() { queue.length = 0; },
  };
}

test("evening quiz: full round with scoring, reveal and podium", async () => {
  const prisma = fakePrisma();
  prisma.db.quizzes.push({ id: "qz", userId: "u1", title: "T", caption: "C", theme: "club", answerSeconds: 10, style: { countdown: 0 }, questions: quizBody().questions });
  const server = http.createServer((q, r) => r.end("ok"));
  const events = [];
  const handle = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, services: { prisma }, onEvent: (e) => events.push(e.type) });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port; const conns = [];
  try {
    const noQuiz = open(port, cookie("u1")); conns.push(noQuiz.ws); await noQuiz.ready;
    noQuiz.send({ t: "host" });
    assert.equal((await noQuiz.wait((m) => m.t === "err")).code, "setup");
    const foreign = open(port, cookie("u2")); conns.push(foreign.ws); await foreign.ready;
    foreign.send({ t: "host", quiz: "qz" });
    assert.equal((await foreign.wait((m) => m.t === "err")).code, "setup", "чужу вікторину використати не можна");

    const host = open(port, cookie("u1")); conns.push(host.ws); await host.ready;
    host.send({ t: "host", quiz: "qz", settings: { shuffleOptions: false } });
    const room = await host.wait((m) => m.t === "room");
    const a = open(port); const b = open(port); conns.push(a.ws, b.ws); await a.ready; await b.ready;
    a.send({ t: "join", room: room.id, name: "Аня" }); b.send({ t: "join", room: room.id, name: "Богдан" });
    assert.equal((await a.wait((m) => m.t === "joined")).theme, "club");
    await b.wait((m) => m.t === "joined");

    host.send({ t: "start" });
    const q1 = await a.wait((m) => m.t === "me" && m.phase === "question" && m.opts);
    assert.deepEqual(q1.opts, ["365", "366", "364", "367"]);
    assert.equal(q1.correct, undefined, "правильна відповідь під час питання не розкривається");
    const hs = await host.wait((m) => m.t === "state" && m.phase === "question");
    assert.equal(hs.question.options[1], "366");
    assert.equal(hs.correct, undefined);

    a.send({ t: "ans", qi: 0, a: 1 });          // правильно
    await assert.rejects(host.wait((m) => m.t === "state" && m.phase === "reveal", 1200), "поки не відповіли всі, питання триває");
    b.send({ t: "ans", qi: 0, a: 0 });          // неправильно: тепер відповіли всі, відповідь показується одразу
    b.send({ t: "ans", qi: 0, a: 1 });          // повторна відповідь ігнорується
    const rev = await host.wait((m) => m.t === "state" && m.phase === "reveal");
    assert.deepEqual(rev.correct, [1]);
    assert.deepEqual(rev.counts, [1, 1, 0, 0]);
    assert.equal(rev.top, undefined, "рейтинг не показується разом із відповіддю");

    host.send({ t: "next" });                    // після питання (не останнього) йде рейтинг
    const st = await host.wait((m) => m.t === "state" && m.phase === "standings");
    assert.equal(st.top[0].name, "Аня");
    assert.equal(st.top[0].place, 1);
    assert.ok(st.top[0].score >= 500 && st.top[0].score <= 1000);
    assert.equal(st.top.find((t) => t.name === "Богдан").score, 0);
    const mst = await a.wait((m) => m.t === "me" && m.phase === "standings");
    assert.equal(mst.place, 1);
    host.send({ t: "next" });
    await host.wait((m) => m.t === "state" && m.phase === "question" && m.qi === 1);
    b.send({ t: "ans", qi: 0, a: 1 });          // відповідь на старе питання ігнорується
    b.send({ t: "ans", qi: 1, a: 3 });          // «всі правильні»
    host.send({ t: "skip" });
    const rev2 = await host.wait((m) => m.t === "state" && m.phase === "reveal" && m.qi === 1);
    assert.deepEqual(rev2.correct, [0, 1, 2, 3]);

    host.send({ t: "next" });                    // після останнього питання одразу переможці, без рейтингу
    const pod = await host.wait((m) => m.t === "state" && m.phase === "podium");
    assert.equal(pod.top.length, 2);
    assert.deepEqual(events, ["room_created", "game_finished"]);
    const me = await a.wait((m) => m.t === "me" && m.phase === "podium");
    assert.ok(me.place >= 1);
  } finally { conns.forEach((c) => c.terminate()); handle.close(); server.close(); }
});

test("evening quiz: showQuestion/avatars can be changed live in lobby, shuffle settings cannot", async () => {
  const prisma = fakePrisma();
  prisma.db.quizzes.push({ id: "qz", userId: "u1", title: "T", caption: "C", theme: "club", answerSeconds: 10, style: { countdown: 0 }, questions: quizBody().questions });
  const server = http.createServer((q, r) => r.end("ok"));
  const handle = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, services: { prisma } });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port; const conns = [];
  try {
    const host = open(port, cookie("u1")); conns.push(host.ws); await host.ready;
    host.send({ t: "host", quiz: "qz", settings: { showQuestion: true, avatars: true, shuffleOptions: false, shuffleQuestions: false } });
    const room = await host.wait((m) => m.t === "room");
    host.send({ t: "settings", settings: { showQuestion: false, avatars: false, shuffleOptions: true, shuffleQuestions: true } });
    const s = await host.wait((m) => m.t === "state" && m.settings.showQuestion === false);
    assert.equal(s.settings.avatars, false);
    assert.equal(s.settings.shuffleOptions, false, "перемішування відповідей не можна змінити після створення кімнати");
    assert.equal(s.settings.shuffleQuestions, false, "перемішування питань так само лишається незмінним");

    const a = open(port); conns.push(a.ws); await a.ready;
    a.send({ t: "join", room: room.id, name: "Аня" });
    await a.wait((m) => m.t === "joined");
    host.send({ t: "start" });
    await host.wait((m) => m.t === "state" && m.phase === "question");
    host.send({ t: "settings", settings: { showQuestion: true } });
    await assert.rejects(host.wait((m) => m.t === "state" && m.settings.showQuestion === true, 500), "поза лобі налаштування вже не змінюються");
  } finally { conns.forEach((c) => c.terminate()); handle.close(); server.close(); }
});

test("quiz library: publish needs verified e-mail, others can copy, admin can unpublish", async () => {
  const { prisma, call, close } = await startApi();
  try {
    const body = quizBody({ isPublic: true });
    // u2 без підтвердженої пошти не може публікувати
    assert.equal((await call("/", "u2", { method: "POST", body })).status, 400);

    const created = await call("/", "u1", { method: "POST", body });
    assert.equal(created.status, 201);
    const id = created.json.quiz.id;
    assert.equal(created.json.quiz.isPublic, true);
    // картинка в публічній вікторині копіюється разом із нею
    const up = await call(`/${id}/images`, "u1", { method: "POST", raw: Buffer.from("89504e470d0a1a0a", "hex"), type: "image/png" });
    const withImg = quizBody({ isPublic: true }); withImg.questions[0].imageId = up.json.imageId;
    await call(`/${id}`, "u1", { method: "PUT", body: withImg });
    await call("/", "u1", { method: "POST", body: quizBody({ title: "Приватна" }) });

    const lib = await call("/library", "u2");
    assert.equal(lib.status, 200);
    assert.equal(lib.json.quizzes.length, 1, "приватні в бібліотеці не видно");
    assert.equal(lib.json.quizzes[0].author, "Аня");
    assert.equal(lib.json.quizzes[0].questions, undefined, "відповіді не віддаються");
    assert.equal((await call("/library?q=корпо", "u2")).json.quizzes.length, 1);
    assert.equal((await call("/library?q=xyz", "u2")).json.quizzes.length, 0);
    assert.equal((await call("/library", null)).status, 401);

    const copy = await call(`/library/${id}/copy`, "u2", { method: "POST" });
    assert.equal(copy.status, 201);
    assert.equal(copy.json.quiz.isPublic, false);
    assert.match(copy.json.quiz.title, /копія/);
    const newImg = copy.json.quiz.questions[0].imageId;
    assert.ok(newImg && newImg !== up.json.imageId, "картинку скопійовано");
    assert.equal((await call(`/images/${newImg}`, "u2")).status, 200);
    assert.equal((await call(`/${id}`, "u2")).status, 404, "оригінал чужий");
    assert.equal((await call("/library/nope/copy", "u2", { method: "POST" })).status, 404);

    // зняття з публікації автором
    const priv = await call(`/${id}`, "u1", { method: "PUT", body: quizBody({ isPublic: false }) });
    assert.equal(priv.json.quiz.isPublic, false);
    assert.equal((await call("/library", "u2")).json.quizzes.length, 0);

    // модерація: лише адмін
    await call(`/${id}`, "u1", { method: "PUT", body: quizBody({ isPublic: true }) });
    assert.equal((await call(`ADMIN/admin/quizzes/${id}/unpublish`, "u1", { method: "POST", body: {} })).status, 403);
    assert.equal((await call(`ADMIN/admin/quizzes/${id}/unpublish`, "boss", { method: "POST", body: {} })).status, 200);
    assert.equal(prisma.db.quizzes.find((q) => q.id === id).isPublic, false);
  } finally { close(); }
});

test("quiz: 2 options, custom style validation, countdown, avatars", async () => {
  const { call, close } = await startApi();
  try {
    const two = quizBody({ questions: [{ text: "Так чи ні?", options: ["Так", "Ні"], correct: 1 }], style: { accent: "#ff0066", bg: "#101010", font: "classic", countdown: 3 } });
    const ok = await call("/", "u1", { method: "POST", body: two });
    assert.equal(ok.status, 201);
    assert.equal(ok.json.quiz.questions[0].options.length, 2);
    assert.equal(ok.json.quiz.style.accent, "#ff0066");
    const bad = (extra) => call("/", "u1", { method: "POST", body: quizBody(extra) });
    assert.equal((await bad({ questions: [{ text: "x", options: ["a"], correct: 0 }] })).status, 400, "один варіант — мало");
    assert.equal((await bad({ questions: [{ text: "x", options: ["a", "b"], correct: 2 }] })).status, 400, "правильна поза списком");
    assert.equal((await bad({ style: { accent: "red" } })).status, 400, "колір лише hex");
    assert.equal((await bad({ style: { font: "comic" } })).status, 400);
    assert.equal((await bad({ style: { countdown: 7 } })).status, 400);
  } finally { close(); }
});

test("evening quiz: countdown before the question, avatars, two-option question", async () => {
  const prisma = fakePrisma();
  prisma.db.quizzes.push({ id: "qz", userId: "u1", title: "T", caption: "C", theme: "club", answerSeconds: 10, style: { countdown: 3 },
    questions: [{ text: "Так чи ні?", options: ["Так", "Ні"], correct: 1 }] });
  const server = http.createServer((q, r) => r.end("ok"));
  const handle = attachGame(server, { game, jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, services: { prisma }, onEvent: () => {} });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port; const conns = [];
  try {
    const host = open(port, cookie("u1")); conns.push(host.ws); await host.ready;
    host.send({ t: "host", quiz: "qz", settings: { shuffleOptions: false } });
    const room = await host.wait((m) => m.t === "room");
    const a = open(port); conns.push(a.ws); await a.ready;
    a.send({ t: "join", room: room.id, name: "Аня", av: { e: 5, c: 200 } });
    await a.wait((m) => m.t === "joined");
    const lobby = await host.wait((m) => m.t === "state" && m.players.length === 1);
    assert.deepEqual(lobby.players[0].av, { e: 5, c: 200 });
    a.send({ t: "av", e: 999, c: 10 });          // поза списком — скидається на безпечне
    const fixed = await host.wait((m) => m.t === "state" && m.players[0]?.av.c === 10);
    assert.equal(fixed.players[0].av.e, 0);

    host.send({ t: "start" });
    const cd = await host.wait((m) => m.t === "state" && m.phase === "countdown");
    assert.ok(cd.cdLeft >= 1 && cd.cdLeft <= 3);
    const pcd = await a.wait((m) => m.t === "me" && m.phase === "countdown");
    assert.equal(pcd.opts, undefined, "питання під час відліку не розкривається");
    a.send({ t: "ans", qi: 0, a: 1 });           // відповідь під час відліку ігнорується
    const q = await host.wait((m) => m.t === "state" && m.phase === "question", 6000);
    assert.equal(q.question.options.length, 2);
    assert.equal(q.answered, 0);
    a.send({ t: "ans", qi: 0, a: 1 }); a.send({ t: "ans", qi: 0, a: 2 });
    const rev = await host.wait((m) => m.t === "state" && m.phase === "reveal");
    assert.deepEqual(rev.counts, [0, 1]);
    host.send({ t: "next" });
    const st = await host.wait((m) => m.t === "state" && (m.phase === "standings" || m.phase === "podium"));
    assert.equal(st.top[0].av.c, 10);
  } finally { conns.forEach((c) => c.terminate()); handle.close(); server.close(); }
});

test("join by code: 6-digit room codes are shared across games and resolve to the game", async () => {
  const { attachGames } = require("../src/games/registry");
  const prisma = fakePrisma();
  prisma.db.quizzes.push({ id: "qz", userId: "u1", title: "T", caption: "", theme: "club", answerSeconds: 10, style: {}, questions: quizBody().questions });
  const app = createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "http://x" });
  const server = http.createServer(app);
  const hub = attachGames(server, { jwtSecret: SECRET, frontendUrl: "http://x", canHost: async () => true, services: { prisma }, onEvent: () => {} });
  app.locals.findRoom = hub.findRoom;
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port; const conns = [];
  try {
    const host = open(port, cookie("u1")); conns.push(host.ws); await host.ready;
    host.send({ t: "host", quiz: "qz", settings: { shuffleOptions: false } });
    const room = await host.wait((m) => m.t === "room");
    assert.match(room.id, /^\d{6}$/);
    const ok = await fetch(`http://localhost:${port}/api/rooms/${room.id.slice(0, 3)}%20${room.id.slice(3)}`);
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).game, "evening-quiz");
    assert.equal((await fetch(`http://localhost:${port}/api/rooms/000000`)).status, 404);
    assert.equal((await fetch(`http://localhost:${port}/api/rooms/abc`)).status, 404);
  } finally { conns.forEach((c) => c.terminate()); hub.close(); server.close(); }
});

test("sample quizzes: valid for the editor rules, published once for the admin", async () => {
  const { SAMPLES, seedSampleQuizzes } = require("../src/lib/sampleQuizzes");
  const { quizSchema } = require("../src/lib/quiz");
  assert.equal(SAMPLES.length, 2);
  for (const s of SAMPLES) {
    const r = quizSchema.safeParse({ ...s, isPublic: true });
    assert.ok(r.success, s.title + ": " + (r.error && JSON.stringify(r.error.issues[0])));
    assert.equal(s.questions.length, 10);
  }
  const db = { quizzes: [], logs: [], users: [{ id: "adm", email: "boss@x.com" }] };
  const prisma = {
    auditLog: { findFirst: async ({ where }) => db.logs.find((l) => l.action === where.action) ?? null, create: async ({ data }) => { db.logs.push(data); return data; } },
    user: { findUnique: async ({ where }) => db.users.find((u) => u.email === where.email) ?? null },
    quiz: { findFirst: async ({ where }) => db.quizzes.find((x) => x.userId === where.userId && x.title === where.title) ?? null, create: async ({ data }) => { db.quizzes.push(data); return data; } },
  };
  assert.deepEqual(await seedSampleQuizzes(prisma, { ADMIN_EMAILS: "nobody@x.com" }), { created: 0, reason: "no-admin" });
  assert.equal(db.logs.length, 0, "без адміністратора позначка не ставиться, щоб спробувати при наступному деплої");
  assert.equal((await seedSampleQuizzes(prisma, { ADMIN_EMAILS: "Boss@x.com, other@x.com" })).created, 2);
  assert.ok(db.quizzes.every((x) => x.isPublic && x.publishedAt && x.userId === "adm"));
  db.quizzes.length = 0;                          // власник видалив приклади
  assert.equal((await seedSampleQuizzes(prisma, { ADMIN_EMAILS: "boss@x.com" })).reason, "already");
  assert.equal(db.quizzes.length, 0, "видалені приклади не повертаються");
});

test("quiz settings: shuffle keeps the correct answer, true/false untouched, defaults and phone question text", async () => {
  const questions = [];
  for (let i = 0; i < 12; i++) questions.push({ text: "Q" + i, options: ["a" + i, "b" + i, "c" + i, "d" + i], correct: i % 4 });
  questions.push({ text: "tf", options: ["Так", "Ні"], correct: 1 });
  const prisma = { quiz: { findFirst: async () => ({ id: "q1", title: "T", caption: "", theme: "club", style: {}, answerSeconds: 20, questions }) } };
  const off = await game.prepare({ quiz: "q1", settings: { shuffleOptions: false, shuffleQuestions: false } }, "u1", { prisma });
  assert.deepEqual(off.quiz.questions.map((q) => q.text), questions.map((q) => q.text));
  assert.equal(off.settings.showQuestion, true);   // за замовчуванням
  const on = await game.prepare({ quiz: "q1", settings: { shuffleOptions: true, shuffleQuestions: true } }, "u1", { prisma });
  assert.equal(on.quiz.questions.length, questions.length);
  for (const q of on.quiz.questions) {
    const orig = questions.find((x) => x.text === q.text);
    assert.equal(q.options[q.correct], orig.options[orig.correct]);   // правильна відповідь та сама
    if (q.text === "tf") assert.deepEqual(q.options, ["Так", "Ні"]);
  }
  assert.notDeepEqual(on.quiz.questions.map((q) => q.text), questions.map((q) => q.text));
  const room = { ...game.createState(on), qi: 0, phase: "question", players: new Map(), qEnd: Date.now() + 5000 };
  const p = { id: "p", score: 0, answer: -1, av: { e: 0, c: 0 } };
  room.players.set("p", p);
  assert.ok(game.playerState(room, p, Date.now()).qtext);
  room.settings = { ...room.settings, showQuestion: false, avatars: false };
  const st = game.playerState(room, p, Date.now());
  assert.equal(st.qtext, undefined); assert.equal(st.avatars, false);
});

test("site theme: public read, admin-only write, validated, last change wins", async () => {
  const { getSiteTheme, setSiteTheme } = require("../src/lib/siteTheme");
  const rows = [];
  const prisma = { auditLog: {
    findFirst: async ({ where }) => [...rows].reverse().find((r) => r.action === where.action) || null,
    create: async ({ data }) => { rows.push(data); return data; } } };
  assert.equal(await getSiteTheme(prisma), "default");
  await setSiteTheme(prisma, "newyear", "u1", "a@b.c");
  assert.equal(await getSiteTheme(prisma), "newyear");
  await setSiteTheme(prisma, "default", "u1", "a@b.c");
  assert.equal(await getSiteTheme(prisma), "default");
  rows.push({ action: "admin.site_theme", metadata: { theme: "evil" } });
  assert.equal(await getSiteTheme(prisma), "default");   // невідому тему ігноруємо
});
