const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { createMusic } = require("../src/lib/music");
const D = require("../src/lib/dj");
const F = require("../src/lib/djForm");
const { createStorage, presign } = require("../src/lib/storage");
const { createDjFiles } = require("../src/lib/djFiles");

const SECRET = "x".repeat(40);
const cookie = (id) => `funhost_token=${jwt.sign({ sub: id }, SECRET)}`;

// Невелика база в пам'яті: рівно ті можливості Prisma, які потрібні розділу.
function table(defaults = {}, unique = []) {
  const rows = []; let n = 0;
  const ok = (r, w = {}) => Object.entries(w).every(([k, v]) => (v && typeof v === "object" && !(v instanceof Date)
    ? ("not" in v ? r[k] !== v.not && r[k] !== undefined && (!("lt" in v) || r[k] < v.lt) : v.in ? v.in.includes(r[k]) : v.gt ? r[k] > v.gt : r[k] != null && r[k] < v.lt) : r[k] === v));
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
  const djForm = table({ type: "", version: 0, notifyAt: null, updatedAt: new Date() }, [["code"]]);
  const owner = (f) => f && { ...f, page: djPage.rows.find((p) => p.id === f.pageId) && { ...djPage.rows.find((p) => p.id === f.pageId), user: user.rows.find((u) => u.id === djPage.rows.find((p) => p.id === f.pageId).userId) } };
  const one = djForm.findUnique, many = djForm.findMany; djForm.findUnique = async (q) => owner(await one(q)); djForm.findMany = async (q) => (await many(q)).map(owner);
  user.rows.push({ id: "u1", email: "dj@x.com", name: "Андрій", status: "ACTIVE", emailVerifiedAt: new Date(), telegramChatId: "77" }, { id: "u2", email: "free@x.com", name: "Без оплати", status: "ACTIVE", emailVerifiedAt: new Date() });
  subscription.rows.push({ id: "s1", userId: "u1", status: "PENDING", plan: { interval: "DAY" } });
  timing.rows.push({ id: "t1", userId: "u1", title: "Оля і Тарас" }, { id: "t2", userId: "u2", title: "Чуже" });
  const page = djPage.findUnique, songs = songRequest.findMany, add = songRequest.create;
  djPage.findUnique = async (q) => { const p = await page(q); return p && { ...p, user: user.rows.find((u) => u.id === p.userId) }; };
  songRequest.findMany = async (q) => (await songs(q)).map((r) => ({ ...r, voteList: q.include ? songVote.rows.filter((v) => v.requestId === r.id && v.guest === q.include.voteList.where.guest) : [] }));
  songRequest.create = async ({ data: { voteList, ...data } }) => { const r = await add({ data }); await songVote.create({ data: { requestId: r.id, ...voteList.create } }); return r; };
  return { user, djPage, songRequest, songVote, subscription, timing, djForm, djFeedback: table({ text: "", stars: null, phone: "", date: "" }), auditLog: table() };
}
const CATALOG = [["d1", "Обійми", "Океан Ельзи"], ["d2", "Despacito", "Luis Fonsi"], ["d3", "Perfect", "Ed Sheeran"], ["d4", "September", "Earth, Wind & Fire"], ["d5", "Hello", "Adele"]].map(([id, title, artist]) => ({ id, title, artist, cover: "" }));

async function start(prisma, extra = {}) {
  delete process.env.DATABASE_URL;
  const music = createMusic({ providers: [async (q) => CATALOG.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(q))] });
  const server = http.createServer(createApp({ prisma, mailer: {}, jwtSecret: SECRET, frontendUrl: "https://funhost.app", admins: [], staticDir: "/nonexistent", music, ...extra }));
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

test("dj form: customer fills it by link, the DJ sees one summary of changes", async (t) => {
  const prisma = fakePrisma(), s = await start(prisma); t.after(s.close);
  assert.equal((await s.call("/mine/forms", { ck: "u2" })).data.code, "payment");
  assert.equal((await s.call("/mine/forms", { ck: "u1", body: { names: "Оля", date: "2027-02-31" } })).status, 400, "такої дати немає");
  const { form } = (await s.call("/mine/forms", { ck: "u1", body: { names: "Олена й Тарас", date: "2027-02-13" } })).data;
  assert.match(form.code, /^[a-z0-9]{16}$/);
  assert.equal(prisma.subscription.rows[0].status, "PENDING", "анкета не починає «день»");
  const a = `/a/${form.code}`, op = async (body) => (await s.call(a, { body }));
  assert.equal((await s.call("/a/aaaaaaaaaaaaaaaa")).data.code, "gone");
  const first = (await s.call(a)).data;
  assert.equal(first.dj, "Андрій"); assert.equal(first.form.changes, undefined); assert.equal(first.form.id, undefined);

  assert.equal((await op({ op: "song", mom: "first", song: { own: "Щось" } })).status, 400, "моменти є лише у весіллі");
  assert.equal((await op({ op: "type", type: "wedding" })).data.form.groups.length, 3);
  assert.equal((await op({ op: "song", mom: "first", song: { track: "d3" } })).data.code, "search", "невідомий код пісні");
  await s.call(`${a}/search?q=perfect`);
  assert.equal((await op({ op: "song", mom: "groom", song: { track: "d3" } })).data.form.mom.groom.song.artist, "Ed Sheeran");
  await op({ op: "at", mom: "groom", at: ["hall"] }); await op({ op: "note", mom: "groom", note: "з 0:45" });
  await op({ op: "off", mom: "fire", off: true });
  assert.equal((await op({ op: "song", mom: "fire", song: { own: "Свічка" } })).data.form.mom.fire.off, undefined);
  const own = await op({ op: "own", name: "Сюрприз" });
  assert.equal(own.data.form.groups[3][1][0][1], "Сюрприз");
  assert.equal((await op({ op: "off", mom: own.data.added, off: true })).data.form.groups.length, 3, "свій момент зникає");
  assert.equal((await op({ op: "song", mom: "__proto__", song: { own: "x" } })).status, 400);

  const pasted = await op({ op: "paste", list: "want", text: "https://open.spotify.com/playlist/abc\n1. ONUKA - Vidlik\nонука – vidlik\nONUKA — Vidlik\n1000 і 1 ніч" });
  assert.equal(pasted.data.added, 4); assert.equal(pasted.data.form.want[0].title, "Плейлист Spotify"); assert.equal(pasted.data.form.want[3].title, "1000 і 1 ніч");
  for (const bad of ["http://x.y", "https://user@evil.com/x"]) assert.equal((await op({ op: "paste", list: "want", text: bad })).status, 400, bad);
  await op({ op: "add", list: "stop", song: { own: "шансон" } });
  await op({ op: "del", list: "stop", id: prisma.djForm.rows[0].data.stop[0].id });

  const mine = (await s.call(`/mine/forms/${form.id}`, { ck: "u1" })).data.form;
  const texts = mine.changes.map((c) => c.t);
  assert.ok(texts.includes("Вихід нареченого: «Perfect», Ed Sheeran. У залі. з 0:45"), texts.join("\n"));
  assert.ok(!texts.some((x) => x.includes("шансон")), "додане й одразу прибране діджея не турбує");
  assert.equal(texts.filter((x) => x.startsWith("Вихід нареченого")).length, 1);

  // Одне повідомлення, коли замовник закінчив; після перегляду зміни зникають, а нові лишаються.
  const sent = [], n = F.createNotifier({ prisma, bot: { sendMessage: async (...x) => sent.push(x) }, frontendUrl: "https://funhost.app" });
  await n.sweep(); assert.equal(sent.length, 0, "ще рано");
  await n.sweep(Date.now() + F.QUIET_MS + 1000); await n.sweep(Date.now() + F.QUIET_MS + 1000);
  assert.equal(sent.length, 1); assert.equal(sent[0][0], "77"); assert.match(sent[0][1], /13 лютого 2027, субота\nВесілля, Олена й Тарас/);
  assert.match(sent[0][2].reply_markup.inline_keyboard[0][0].web_app.url, /^https:\/\/funhost\.app\/tg\/index\.html\?go=form&id=/);
  const seenVersion = (await s.call(`/mine/forms/${form.id}`, { ck: "u1" })).data.form.version;
  await op({ op: "field", field: "place", value: "Сад <b>" });
  const seen = (await s.call(`/mine/forms/${form.id}/seen`, { ck: "u1", body: { version: seenVersion } })).data.form;
  assert.deepEqual(seen.changes.map((c) => c.t), ["Місце: Сад <b>"]);
  await n.sweep(Date.now() + F.QUIET_MS + 1000);
  assert.equal(sent.length, 2); assert.match(sent[1][1], /1 зміна[\s\S]*Сад &lt;b&gt;/);

  // Двоє правлять одночасно: нічого не губиться.
  await Promise.all(["А", "Б", "В"].map((x) => op({ op: "add", list: "stop", song: { own: x } })));
  assert.equal(prisma.djForm.rows[0].data.stop.length, 3);

  prisma.subscription.rows[0].status = "CANCELED";
  assert.equal((await op({ op: "field", field: "text", value: "Тихіше" })).status, 200, "відповіді замовника не губляться без тарифу");
  assert.equal((await s.call("/mine/forms", { ck: "u1" })).data.code, "payment");
  prisma.subscription.rows[0].status = "PENDING";
  assert.equal((await s.call(`/mine/forms/${form.id}`, { ck: "u1", method: "DELETE" })).data.forms.length, 0);
  assert.equal((await s.call(a)).status, 404);
});

test("storage: signature matches the published AWS example", () => {
  const url = presign({ host: "examplebucket.s3.amazonaws.com", path: "/test.txt", region: "us-east-1", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", expires: 86400, now: new Date("2013-05-24T00:00:00Z") });
  assert.match(url, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
  assert.equal(createStorage({}).enabled, false);
});

test("dj form: customer's own track goes to storage, only the DJ gets a link, leftovers are removed", async (t) => {
  const objects = new Map(), at = new Date(Date.now() - 3 * 24 * 3600 * 1000);
  const storage = createStorage({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "b" }, { fetch: async (url, { method }) => {
    const u = new URL(url), key = u.pathname.split("/").slice(2).join("/");
    if (method === "HEAD") return new Response(null, objects.has(key) ? { status: 200, headers: { "content-length": String(objects.get(key)) } } : { status: 404 });
    if (method === "DELETE") { objects.delete(key); return new Response(null, { status: 204 }); }
    return new Response(`<R><IsTruncated>false</IsTruncated>${[...objects.keys()].map((k) => `<Contents><Key>${k}</Key><LastModified>${at.toISOString()}</LastModified></Contents>`).join("")}</R>`);
  } });
  const prisma = fakePrisma(), s = await start(prisma, { storage }); t.after(s.close);
  const { form } = (await s.call("/mine/forms", { ck: "u1", body: { names: "Оля", date: "2027-02-13" } })).data, a = `/a/${form.code}`;
  await s.call(a, { body: { op: "type", type: "wedding" } });
  assert.equal((await s.call(a)).data.files, true);
  for (const bad of [{ name: "x.exe", size: 5 }, { name: "x.mp3", size: 60e6 }]) assert.equal((await s.call(`${a}/upload`, { body: bad })).status, 400);
  const upload = async (name, size = 1000) => { const r = (await s.call(`${a}/upload`, { body: { name, size: 1000 } })).data; const key = new URL(r.url).pathname.slice(3); if (size) objects.set(key, size); return { ticket: r.ticket, key }; };

  const lost = await upload("нарізка.mp3", 0);
  assert.equal((await s.call(a, { body: { op: "song", mom: "first", song: { file: lost.ticket } } })).status, 400, "файл не долетів");
  const huge = await upload("велике.wav", 60e6);
  assert.equal((await s.call(a, { body: { op: "song", mom: "first", song: { file: huge.ticket } } })).status, 400); assert.equal(objects.has(huge.key), false);
  const one = await upload("Наша нарізка.mp3"), r = await s.call(a, { body: { op: "song", mom: "first", song: { file: one.ticket } } });
  const song = r.data.form.mom.first.song;
  assert.equal(song.title, "Наша нарізка"); assert.deepEqual(song.file, { ext: "mp3", size: 1000 }, "ключ файлу не видно");
  assert.equal((await s.call(a, { body: { op: "add", list: "want", song: { file: one.ticket } } })).status, 400, "той самий файл двічі");

  const get = (id, ck) => fetch(`${s.url}/mine/forms/${form.id}/file/${id}?download=1`, { redirect: "manual", headers: ck ? { cookie: cookie(ck) } : {} });
  assert.equal((await get(song.id)).status, 401);
  const link = await get(song.id, "u1"); assert.equal(link.status, 302); assert.match(link.headers.get("location"), /^https:\/\/acc\.r2\.cloudflarestorage\.com\/b\/forms\/.*attachment/);

  const two = await upload("друга.wav");
  await s.call(a, { body: { op: "song", mom: "first", song: { file: two.ticket } } }); await new Promise((x) => setTimeout(x, 20));
  assert.equal(objects.has(one.key), false, "замінений файл видалено"); assert.equal(prisma.djForm.rows[0].hasFiles, true);

  objects.set("forms/gone/x.mp3", 5); await upload("кинуте.mp3");
  const files = createDjFiles({ prisma, storage, jwtSecret: SECRET });
  await files.purge(); assert.deepEqual([...objects.keys()], [two.key], "лишився тільки потрібний файл");
  await files.purge(Date.parse("2027-03-20")); assert.equal(objects.size, 0, "30 днів після свята");
  assert.equal(prisma.djForm.rows[0].data.mom.first.song.expired, true); assert.equal(prisma.djForm.rows[0].data.mom.first.song.title, "друга");
});

test("dj form sample: works without an account and stores nothing", async (t) => {
  const prisma = fakePrisma(), s = await start(prisma); t.after(s.close);
  const first = (await s.call("/a/pryklad")).data;
  assert.equal(first.form.mom.first.song.title, "Perfect"); assert.equal(first.sheet.changes.length, 2); assert.equal(first.files, "sample");
  assert.equal(new Date(first.form.date).getUTCDay(), 6);
  const op = (body, state) => s.call("/a/pryklad", { body: { ...body, state } });
  const a = (await op({ op: "add", list: "stop", song: { own: "шансон" } }, first.state)).data;
  assert.equal(a.form.stop.length, 2); assert.ok(a.sheet.changes.some((c) => c.t.includes("шансон")));
  assert.equal((await op({ op: "seen" }, a.state)).data.sheet.changes.length, 0);
  assert.equal((await op({ op: "off", mom: "dad", off: true }, "підробка")).data.form.stop.length, 1, "чужий стан не приймаємо");
  const many = Array.from({ length: 140 }, (_, i) => `Виконавець ${i} - ${"Дуже довга назва пісні ".repeat(3)}${i}`).join("\n").slice(0, 9000);
  assert.equal((await op({ op: "paste", list: "want", text: many }, first.state)).status, 400);
  assert.equal(prisma.djForm.rows.length, 0);
});

test("dj: пульт у телефоні веде чергу ключем пульта, але не бачить профілю й анкет", async (t) => {
  const { signPult } = require("../src/lib/telegramApp");
  const prisma = fakePrisma(), s = await start(prisma); t.after(s.close);
  prisma.user.rows[1].telegramChatId = "88";
  prisma.timing.findMany = async ({ where }) => prisma.timing.rows.filter((r) => r.userId === where.userId);
  const as = (token) => async (path, method = "GET", body) => {
    const r = await fetch(`${s.url}${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
  const dj = as(signPult(prisma.user.rows[0], SECRET)), other = as(signPult(prisma.user.rows[1], SECRET));
  for (const bad of ["x", jwt.sign({ sub: "u1" }, SECRET)]) assert.equal((await as(bad)("/mine/state")).data.code, "auth");
  assert.equal((await dj("/mine/state")).data.state.on, false);
  assert.deepEqual((await dj("/mine/start")).data, { startsDay: true, events: [{ id: "t1", title: "Оля і Тарас" }] });
  assert.equal((await dj("/mine/evening", "POST", { on: true, timingId: "t1" })).data.state.on, true);
  assert.equal((await dj("/mine/start")).data.startsDay, false);

  const q = `/q/${prisma.djPage.rows[0].code}`;
  await s.call(`${q}/songs`, { guest: "g1", body: { own: "Наша пісня", name: "Оля", dedication: "Для мами" } });
  const [song] = (await dj("/mine/state")).data.state.songs;
  assert.equal(song.by, "Оля");
  assert.equal((await dj(`/mine/songs/${song.id}/show`, "POST", {})).status, 200);
  assert.equal((await dj(`/mine/songs/${song.id}`, "POST", { status: "done" })).data.state.playing.title, "Наша пісня");
  assert.equal((await dj("/mine/playing", "DELETE")).data.state.playing, null);

  // Чужий діджей: свій тариф і своя черга, до цієї пісні не дотягнутися.
  assert.equal((await other("/mine/state")).data.code, "payment");
  prisma.subscription.rows.push({ id: "s2", userId: "u2", status: "ACTIVE", startsAt: new Date(0), endsAt: new Date(Date.now() + 1e8), plan: { interval: "MONTH" } });
  assert.deepEqual((await other("/mine/state")).data.state.songs, []);
  await other(`/mine/songs/${song.id}`, "POST", { status: "no" });
  assert.equal(prisma.songRequest.rows[0].status, "done");

  for (const [path, method] of [["/mine", "GET"], ["/mine", "PUT"], ["/mine/screen", "GET"], ["/mine/feedback/r1", "DELETE"]]) assert.equal((await dj(path, method, method === "PUT" ? { name: "Інше" } : undefined)).status, 401, `${method} ${path}`);
  prisma.user.rows[0].telegramChatId = null;
  assert.equal((await dj("/mine/state")).status, 401, "після відвʼязування ключ не діє");
});

test("dj: бот пише про нові пісні одним повідомленням, не частіше за проміжок і не тоді, коли пульт відкрито", async () => {
  const { createSongNews } = require("../src/lib/djSongNews");
  const prisma = fakePrisma(), sent = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const page = await prisma.djPage.create({ data: { userId: "u1", code: "abcdefgh", name: "DJ" } });
  const news = createSongNews({ prisma, bot: { enabled: true, sendMessage: async (...a) => sent.push(a) }, frontendUrl: "https://funhost.app", firstMs: 20, everyMs: 400, watchMs: 100 });
  const add = async (title, status = "new") => { const r = await prisma.songRequest.create({ data: { pageId: page.id, title, artist: "", by: "О<ля", guest: "g", status, voteList: { create: { guest: "g" } } } }); news.add(page.id, r.id); };
  await add("Перша"); await add("Друга"); await add("Уже зіграна", "done"); await wait(80);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], "77"); assert.match(sent[0][1], /Нові пісні: 2/); assert.match(sent[0][1], /О&lt;ля/); assert.doesNotMatch(sent[0][1], /Уже/);
  assert.equal(sent[0][2].reply_markup.inline_keyboard[0][0].web_app.url, "https://funhost.app/tg/index.html?go=songs");
  await add("Третя"); await wait(100);
  assert.equal(sent.length, 1, "наступне повідомлення чекає");
  await wait(400);
  assert.equal(sent.length, 2); assert.match(sent[1][1], /Нові пісні: 1/);
  await wait(420); news.watching(page.id); await add("Четверта"); await wait(80);
  assert.equal(sent.length, 2, "пульт відкрито, повідомлення зайве");
});

test("dj: пульт у телефоні створює й читає анкети, але не видаляє їх і не бачить чужих", async (t) => {
  const { signPult } = require("../src/lib/telegramApp");
  const prisma = fakePrisma(), s = await start(prisma); t.after(s.close);
  prisma.user.rows[1].telegramChatId = "88";
  prisma.subscription.rows.push({ id: "s2", userId: "u2", status: "ACTIVE", startsAt: new Date(0), endsAt: new Date(Date.now() + 1e8), plan: { interval: "MONTH" } });
  const as = (user) => async (path, method = "GET", body) => {
    const r = await fetch(`${s.url}/mine/forms${path}`, { method, headers: { authorization: `Bearer ${signPult(user, SECRET)}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
  const dj = as(prisma.user.rows[0]), other = as(prisma.user.rows[1]);
  const { form } = (await dj("", "POST", { names: "Ірина й Максим", date: "2027-02-14" })).data;
  await s.call(`/a/${form.code}`, { body: { op: "type", type: "wedding" } });
  await s.call(`/a/${form.code}`, { body: { op: "add", list: "want", song: { own: "Обійми" } } });
  const got = (await dj(`/${form.id}`)).data.form;
  assert.equal(got.want[0].title, "Обійми"); assert.equal((await dj("")).data.forms[0].changes, 2);
  assert.deepEqual((await other("")).data.forms, []);
  for (const [path, method, body] of [[`/${form.id}`, "GET"], [`/${form.id}/seen`, "POST", { version: 9 }], [`/${form.id}/file/${got.want[0].id}/link`, "GET"]]) assert.equal((await other(path, method, body)).status, 404, path);
  assert.equal((await dj(`/${form.id}/file/${got.want[0].id}/link`)).status, 404, "у пісні немає файлу");
  assert.equal((await dj(`/${form.id}`, "DELETE")).status, 401, "видаляють лише на сайті");
  assert.equal((await dj(`/${form.id}/seen`, "POST", { version: got.version })).data.form.changes.length, 0);
});
