const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { createMusic } = require("../src/lib/music");
const D = require("../src/lib/dj");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;

// Невелика база в пам'яті: рівно ті можливості Prisma, які потрібні розділу.
function table(defaults = {}, unique = []) {
  const rows = []; let n = 0;
  const ok = (r, w = {}) => Object.entries(w).every(([k, v]) => (v && typeof v === "object" && !(v instanceof Date)
    ? (v.in ? v.in.includes(r[k]) : v.gt ? r[k] > v.gt : r[k] != null && r[k] < v.lt) : r[k] === v));
  const set = (r, data) => { for (const [k, v] of Object.entries(data)) r[k] = v && v.increment !== undefined ? r[k] + v.increment : v; return r; };
  return {
    rows,
    findUnique: async ({ where }) => { const r = rows.find((x) => ok(x, where)); return r ? { ...r } : null; },
    findFirst: async ({ where }) => { const r = rows.find((x) => ok(x, where)); return r ? { ...r } : null; },
    findMany: async ({ where } = {}) => rows.filter((r) => ok(r, where)).map((r) => ({ ...r })),
    count: async ({ where }) => rows.filter((r) => ok(r, where)).length,
    create: async ({ data }) => { const r = { id: `r${++n}`, createdAt: new Date(), ...defaults, ...data }; if (unique.some((u) => rows.some((x) => u.every((k) => x[k] === r[k])))) throw Object.assign(new Error("dup"), { code: "P2002" }); rows.push(r); return { ...r }; },
    update: async ({ where, data }) => ({ ...set(rows.find((r) => ok(r, where)), data) }),
    updateMany: async ({ where, data }) => { const l = rows.filter((r) => ok(r, where)); l.forEach((r) => set(r, data)); return { count: l.length }; },
    deleteMany: async ({ where }) => { const keep = rows.filter((r) => !ok(r, where)), count = rows.length - keep.length; rows.splice(0, rows.length, ...keep); return { count }; },
  };
}
function fakePrisma() {
  const user = table(), djPage = table({ phone: "", telegram: "", instagram: "", tipUrl: "", ban: [], eveningAt: null, eventTitle: "", shown: null, playing: null }, [["userId"], ["code"]]);
  const songRequest = table({ votes: 1, status: "new", dedication: "" }), songVote = table({}, [["requestId", "guest"]]), subscription = table(), timing = table();
  user.rows.push({ id: "u1", email: "dj@x.com", name: "Андрій", status: "ACTIVE", emailVerifiedAt: new Date(), telegramChatId: "77" }, { id: "u2", email: "free@x.com", name: "Без оплати", status: "ACTIVE", emailVerifiedAt: new Date() });
  subscription.rows.push({ id: "s1", userId: "u1", status: "PENDING", plan: { interval: "DAY" } });
  timing.rows.push({ id: "t1", userId: "u1", title: "Оля і Тарас" }, { id: "t2", userId: "u2", title: "Чуже" });
  const page = djPage.findUnique, songs = songRequest.findMany, add = songRequest.create;
  djPage.findUnique = async (q) => { const p = await page(q); return p && { ...p, user: user.rows.find((u) => u.id === p.userId) }; };
  songRequest.findMany = async (q) => (await songs(q)).map((r) => ({ ...r, voteList: q.include ? songVote.rows.filter((v) => v.requestId === r.id && v.guest === q.include.voteList.where.guest) : [] }));
  songRequest.create = async ({ data: { voteList, ...data } }) => { const r = await add({ data }); await songVote.create({ data: { requestId: r.id, ...voteList.create } }); return r; };
  return { user, djPage, songRequest, songVote, subscription, timing, djFeedback: table({ text: "", stars: null, phone: "", date: "" }), auditLog: table() };
}
const CATALOG = [["d1", "Обійми", "Океан Ельзи"], ["d2", "Despacito", "Luis Fonsi"], ["d3", "Perfect", "Ed Sheeran"], ["d4", "September", "Earth, Wind & Fire"], ["d5", "Hello", "Adele"]].map(([id, title, artist]) => ({ id, title, artist, cover: "" }));

async function start(prisma) {
  delete process.env.DATABASE_URL;
  const music = createMusic({ providers: [async (q) => CATALOG.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(q))] });
  const server = http.createServer(createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "https://funhost.app", admins: [], staticDir: "/nonexistent", music }));
  await new Promise((r) => server.listen(0, r));
  const call = async (path, { method, ck, body, guest } = {}) => {
    const res = await fetch(`http://localhost:${server.address().port}/api/dj${path}`, { method: method || (body ? "POST" : "GET"), headers: { ...(ck && { cookie: cookie(ck) }), ...(guest && { "x-guest-key": guest.padEnd(20, "0") }), ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  return { call, url: `http://localhost:${server.address().port}/api/dj`, close: () => server.close() };
}

test("dj: evening, requests, votes, ban list and dedication", async (t) => {
  const prisma = fakePrisma(), s = await start(prisma); t.after(s.close);
  assert.equal((await s.call("/mine")).status, 401);
  assert.equal((await s.call("/mine", { ck: "u2" })).data.code, "payment");
  const { page } = (await s.call("/mine", { ck: "u1" })).data;
  assert.match(page.code, /^[a-z0-9]{8}$/);
  assert.equal((await s.call("/mine", { ck: "u1" })).data.page.code, page.code, "код постійний");
  const q = `/q/${page.code}`;

  assert.equal((await s.call(q)).data.on, false);
  assert.equal((await s.call(`${q}/songs`, { guest: "g1", body: { own: "Щось", name: "Оля" } })).data.code, "off");
  assert.equal(prisma.subscription.rows[0].status, "PENDING", "налаштування не починають «день»");
  assert.equal((await s.call("/mine/evening", { ck: "u1", body: { on: true, timingId: "t2" } })).status, 404, "чуже свято");
  assert.equal((await s.call("/mine/evening", { ck: "u1", body: { on: true, timingId: "t1" } })).data.state.eventTitle, "Оля і Тарас");
  assert.equal(prisma.subscription.rows[0].status, "ACTIVE", "вечір починає «день»");

  await s.call("/mine", { ck: "u1", method: "PUT", body: { name: "DJ Андрій", ban: ["despacito", "despacito", "а"] } });
  assert.deepEqual(prisma.djPage.rows[0].ban, ["despacito"]);
  assert.equal((await s.call(`${q}/search?q=despa`, { guest: "g1" })).data.tracks[0].banned, true);
  assert.equal((await s.call(`${q}/songs`, { guest: "g1", body: { track: "d2", name: "Оля" } })).status, 400);
  assert.equal((await s.call(`${q}/songs`, { guest: "g1", body: { track: "d99", name: "Оля" } })).data.code, "search", "невідомий код пісні");

  await s.call(`${q}/search?q=о`, { guest: "g1" }); for (const w of ["обійми", "perfect", "september", "hello"]) await s.call(`${q}/search?q=${encodeURIComponent(w)}`, { guest: "g1" });
  const first = await s.call(`${q}/songs`, { guest: "g1", body: { track: "d1", name: "Оля", dedication: "Для мами" } });
  assert.equal(first.status, 201); assert.equal(first.data.left, 2); assert.equal(first.data.songs[0].voted, true);
  const again = await s.call(`${q}/songs`, { guest: "g2", body: { track: "d1", name: "Іван", dedication: "Інша" } });
  assert.equal(again.data.joined, true); assert.equal(again.data.songs[0].votes, 2);
  assert.equal(prisma.songRequest.rows[0].dedication, "Для мами", "чужа присвята не перезаписується");
  const id = first.data.songs[0].id;
  await s.call(`${q}/songs/${id}/vote`, { guest: "g2", body: { on: true } });
  assert.equal(prisma.songRequest.rows[0].votes, 2, "один голос на гостя");
  assert.equal((await s.call(`${q}/songs/${id}/vote`, { guest: "g2", body: { on: false } })).data.songs[0].votes, 1);
  await s.call(`${q}/songs`, { guest: "g1", body: { track: "d3", name: "Оля" } }); await s.call(`${q}/songs`, { guest: "g1", body: { track: "d4", name: "Оля" } });
  assert.equal((await s.call(`${q}/songs`, { guest: "g1", body: { track: "d5", name: "Оля" } })).data.code, "limit");
  assert.equal(first.data.songs[0].by, undefined, "імена гостей бачить лише діджей");

  assert.equal((await s.call("/mine/screen", { ck: "u1" })).data.shown, null);
  await s.call(`/mine/songs/${id}/show`, { ck: "u1", body: {} });
  assert.equal((await s.call("/mine/screen", { ck: "u1" })).data.shown.text, "Для мами");
  assert.equal((await s.call(`/mine/songs/${id}`, { ck: "u1", body: { status: "done" } })).data.state.songs.length, 2);
  assert.equal((await s.call(q, { guest: "g1" })).data.mine.find((m) => m.id === id).status, "playing");

  // «Зараз грає»: плашка на екрані й у гостя, з неї можна вивести присвяту; повернення в чергу її знімає.
  assert.equal((await s.call("/mine/screen", { ck: "u1" })).data.playing.title, "Обійми");
  const seen = (await s.call(q, { guest: "g1" })).data;
  assert.equal(seen.playing.title, "Обійми"); assert.equal(seen.playing.by, undefined);
  assert.equal((await s.call(`/mine/songs/${id}/show`, { ck: "u1", body: {} })).status, 200);
  assert.equal((await s.call("/mine/state", { ck: "u1" })).data.state.closed[0].id, id);
  const back = (await s.call(`/mine/songs/${id}`, { ck: "u1", body: { status: "take" } })).data.state;
  assert.equal(back.playing, null); assert.equal(back.songs.length, 3); assert.equal(back.closed.length, 0);
  await s.call(`/mine/songs/${id}`, { ck: "u1", body: { status: "done" } });
  assert.equal((await s.call("/mine/playing", { ck: "u1", method: "DELETE" })).data.state.playing, null);
  assert.equal(D.playingNow({ eveningAt: new Date(), playing: { at: Date.now() - D.PLAYING_MS - 1 } }), null, "3 хвилини минули");

  // Вписане своїми словами інші гості бачать лише після «Беру».
  const own = await s.call(`${q}/songs`, { guest: "g3", body: { own: "якийсь жарт", name: "Хтось" } });
  assert.equal(own.data.mine[0].title, "якийсь жарт");
  assert.ok(!(await s.call(q, { guest: "g1" })).data.songs.some((x) => x.title === "якийсь жарт"));
  await s.call(`/mine/songs/${own.data.mine[0].id}`, { ck: "u1", body: { status: "take" } });
  assert.ok((await s.call(q, { guest: "g1" })).data.songs.some((x) => x.title === "якийсь жарт"));

  await s.call("/mine/evening", { ck: "u1", body: { on: false } });
  assert.equal(prisma.songRequest.rows.length, 0);
});

test("dj: feedback, contacts after access ends, tip links, purge", async (t) => {
  const prisma = fakePrisma(), s = await start(prisma); t.after(s.close);
  const { page } = (await s.call("/mine", { ck: "u1" })).data, q = `/q/${page.code}`;
  assert.equal((await s.call(`${q}/lead`, { guest: "g1", body: { name: "Ігор", phone: "abc" } })).status, 400);
  assert.equal((await s.call(`${q}/lead`, { guest: "g1", body: { name: "Ігор", phone: "+380 67 123 45 67" } })).status, 201);
  assert.equal((await s.call(`${q}/review`, { guest: "g1", body: { name: "Ігор", stars: 6 } })).status, 400);
  assert.equal((await s.call(`${q}/review`, { guest: "g1", body: { name: "Ігор", stars: 5 } })).status, 201);
  assert.equal((await s.call("/mine/state", { ck: "u1" })).data.state.feedback.length, 2);

  const put = (tipUrl) => s.call("/mine", { ck: "u1", method: "PUT", body: { name: "DJ", tipUrl, telegram: "@dj_andrii" } });
  assert.equal((await put("send.monobank.ua/jar/abc")).data.page.tipUrl, "https://send.monobank.ua/jar/abc");
  for (const bad of ["javascript:alert(1)", "https://monobank.ua.evil.com/x", "http://send.monobank.ua/x", "https://user@evil.com"]) assert.equal((await put(bad)).status, 400, bad);

  prisma.subscription.rows[0].status = "CANCELED";
  const frozen = (await s.call(q, { guest: "g1" })).data;
  assert.deepEqual(frozen, { name: "DJ", frozen: true, on: false }, "закрита сторінка не показує контактів");
  assert.equal((await s.call(`${q}/lead`, { guest: "g1", body: { name: "Ігор", phone: "+380671234567" } })).status, 403);
  assert.equal((await s.call("/q/zzzzzzzz")).status, 404);

  prisma.djPage.rows[0].eveningAt = new Date(Date.now() - D.EVENING_MS - 1000);
  await prisma.songRequest.create({ data: { pageId: "r1", title: "x", guest: "g", createdAt: new Date(Date.now() - D.EVENING_MS - 1000), voteList: { create: { guest: "g" } } } });
  await D.purge(prisma);
  assert.equal(prisma.djPage.rows[0].eveningAt, null); assert.equal(prisma.songRequest.rows.length, 0); assert.equal(prisma.djFeedback.rows.length, 2);
});

test("dj: trial screen lasts 5 minutes a day per browser", async (t) => {
  const s = await start(fakePrisma()); t.after(s.close);
  const trial = async (cookie) => { const r = await fetch(s.url + "/trial", { method: "POST", headers: cookie ? { cookie } : {} }); return { status: r.status, data: await r.json(), cookie: (r.headers.get("set-cookie") || "").split(";")[0] }; };
  const a = await trial();
  assert.ok(a.data.leftMs > 290000 && a.data.leftMs <= 300000);
  const b = await trial(a.cookie);
  assert.equal(b.status, 200, "оновлення сторінки продовжує той самий час"); assert.ok(b.data.leftMs <= a.data.leftMs);
  const old = `funhost_guest_demo=${jwt.sign({ typ: "guest-demo", games: { "dj-screen": Date.now() - 6 * 60 * 1000 } }, SECRET)}`;
  assert.equal((await trial(old)).data.code, "used");
  for (let i = 0; i < 9; i++) assert.equal((await trial()).status, 200);
  assert.equal((await trial()).status, 429, "нові вікна інкогніто не дають безкінечного часу");
});

test("music: cache, fallback catalogue and outage", async () => {
  let n = 0;
  const m = createMusic({ providers: [async () => { n++; throw new Error("ліміт"); }, async (q) => [{ id: "i1", title: q, artist: "A", cover: "" }, { id: "i2", title: q, artist: "A", cover: "" }]] });
  assert.equal((await m.search("  Обійми! ")).length, 1, "повтори прибрано");
  await m.search("обійми");
  assert.equal(n, 1, "повторний запит береться з кешу"); assert.equal(m.get("i1").title, "обійми");
  assert.equal(await createMusic({ providers: [async () => { throw new Error("x"); }] }).search("щось"), null);
  assert.equal(D.isBanned(["ABBA"], "Dancing Queen", "ABBA"), true); assert.equal(D.isBanned(["мир"], "Тимур", "Мирослава"), false);
});

test("dj: after access ends the page works till the end of the day or of the running evening", async () => {
  const prisma = fakePrisma(), user = prisma.user.rows[0], sub = prisma.subscription.rows[0];
  Object.assign(sub, { status: "ACTIVE", endsAt: new Date("2026-12-22T18:00:00Z") }); // 20:00 за Києвом
  const at = (iso, eveningAt = null) => D.canUse(prisma, user, [], { eveningAt: eveningAt && new Date(eveningAt) }, new Date(iso));
  assert.equal(await at("2026-12-22T21:59:00Z"), true, "23:59 того ж дня");
  assert.equal(await at("2026-12-22T22:01:00Z"), false, "00:01 наступного дня");
  assert.equal(await at("2026-12-22T23:30:00Z", "2026-12-22T17:00:00Z"), true, "вечір ще йде");
  assert.equal(await at("2026-12-22T23:30:00Z", "2026-12-22T19:00:00Z"), false, "вечір почали вже без доступу");
  assert.equal(await at("2026-12-23T17:30:00Z", "2026-12-22T17:00:00Z"), false, "забутий вечір не подовжує доступ");
  sub.status = "CANCELED";
  assert.equal(await at("2026-12-22T19:00:00Z"), false, "скасований доступ без відстрочки");
});
