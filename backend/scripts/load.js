// Перевірка під навантаженням: багато великих ігор одночасно. ЛИШЕ для копії сайту на своєму комп'ютері.
//   node scripts/load.js [кімнат кожної гри] [гостей у кімнаті] [секунд]
// Потрібна окрема порожня база в DATABASE_URL (скрипт створює в ній тестові акаунти), сервер запускає сам.
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const WebSocket = require("ws");

const dbUrl = process.env.DATABASE_URL || "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(dbUrl)) { console.error("DATABASE_URL має вести на localhost: живу базу не навантажуємо."); process.exit(1); }
const [ROOMS = 2, GUESTS = 150, SECS = 25] = process.argv.slice(2).map(Number);
const PORT = Number(process.env.LOAD_PORT) || 3999, BASE = `localhost:${PORT}`, SECRET = "load-test-".padEnd(48, "x");
const GAMES = (process.env.LOAD_GAMES || "loud-races,evening-quiz,greetings-wall,who-among-us,yalynkobud,photo-tree,catch-moment").split(",");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : null; };
const jpeg = (kb) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(kb * 1024)]).toString("base64")}`;
const SMALL = jpeg(9);

async function seed(n) {
  process.env.DATABASE_URL = dbUrl;
  const prisma = require("../src/config/prisma"), jwt = require("jsonwebtoken");
  const plan = await prisma.plan.upsert({ where: { code: "month" }, update: {}, create: { code: "month", name: "m", interval: "MONTH", priceUah: 1 } });
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = await prisma.user.create({ data: { email: `${crypto.randomUUID()}@load.test`, name: "Л", passwordHash: "x", emailVerifiedAt: new Date() } });
    await prisma.subscription.create({ data: { userId: u.id, planId: plan.id, status: "ACTIVE", startsAt: new Date(), endsAt: new Date(Date.now() + 864e5) } });
    const quiz = await prisma.quiz.create({ data: { userId: u.id, title: "Тест", answerSeconds: 10, questions: Array.from({ length: 10 }, (_, q) => ({ text: `Запитання ${q}`, options: ["А", "Б", "В", "Г"], correct: 1 })) } });
    out.push({ cookie: `funhost_token=${jwt.sign({ sub: u.id }, SECRET, { jwtid: crypto.randomUUID() })}`, quiz: quiz.id });
  }
  await prisma.$disconnect();
  return out;
}

const stats = { gaps: [], hostGaps: [], http: [], httpErr: 0, drops: 0, errs: {}, bytes: 0, joined: 0 };
let measuring = false, stopping = false;
function socket(game, cookie, onMsg) {
  const ws = new WebSocket(`ws://${BASE}/ws/${game}`, { headers: cookie ? { cookie } : {}, perMessageDeflate: false });
  ws.last = 0;
  ws.on("message", (d) => {
    if (measuring) stats.bytes += d.length;
    const m = JSON.parse(d);
    if (m.t === "err") stats.errs[m.msg] = (stats.errs[m.msg] || 0) + 1;
    if (m.t === "me" || m.t === "state") { const now = performance.now(); if (measuring && ws.last) (m.t === "me" ? stats.gaps : stats.hostGaps).push(now - ws.last); ws.last = now; }
    onMsg(m);
  });
  ws.on("close", () => { if (!stopping) stats.drops++; });
  ws.on("error", () => {});
  ws.tx = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  return ws;
}

async function room(game, host) {
  const socks = [];
  const h = await new Promise((resolve, reject) => {
    const ws = socket(game, host.cookie, (m) => {
      if (m.t === "room") resolve({ ws, id: m.id });
      if (m.t === "state") ws.st = m;
      if (m.t === "err") reject(new Error(`${game}: ${m.msg}`));
    });
    ws.on("open", () => ws.tx({ t: "host", quiz: host.quiz, settings: { moderation: false, maxPlayers: 200 } }));
  });
  socks.push(h.ws);
  const guests = Math.min(GUESTS, game === "photo-tree" ? 100 : 200);
  for (let i = 0; i < guests; i++) {
    const ws = socket(game, null, (m) => { if (m.t === "joined") stats.joined++; if (m.t === "me") ws.me = m; });
    ws.on("open", () => ws.tx({ t: "join", room: h.id, name: `Гість ${i}`, ...(game === "who-among-us" && { fact: `Факт ${i}` }) }));
    socks.push(ws);
    if (i % 25 === 24) await sleep(30);
  }
  const every = (ms, fn) => { const t = setInterval(() => (stopping ? clearInterval(t) : fn()), ms); };
  const g = socks.slice(1), some = () => g[Math.floor(Math.random() * g.length)];
  return () => { // починає гру
    const hs = (o) => h.ws.tx(o);
    if (game === "loud-races") { hs({ t: "start" }); g.forEach((w) => every(70, () => w.tx({ t: "lvl", v: 0.3 + Math.random() * 0.3 }))); }
    if (game === "yalynkobud") { hs({ t: "start" }); g.forEach((w) => every(200, () => w.tx({ t: "tap", n: 1 }))); }
    if (game === "evening-quiz") { hs({ t: "start" }); every(1500, () => { hs({ t: "next" }); }); every(1000, () => g.forEach((w) => { if (w.me?.phase === "question" && w.me.answer === -1 && Math.random() < 0.4) w.tx({ t: "ans", qi: w.me.qi, a: Math.floor(Math.random() * 4) }); })); }
    if (game === "greetings-wall") every(150, () => some().tx({ t: "greet", name: "Гість", text: `Вітаю ${Math.random()}` }));
    if (game === "who-among-us") { hs({ t: "round" }); every(5000, () => hs({ t: "round" })); every(1000, () => g.forEach((w) => { const o = w.me?.options; if (o && !w.me.pick) w.tx({ t: "pick", key: o[Math.floor(Math.random() * o.length)].key }); })); }
    if (game === "photo-tree") every(300, () => some().tx({ t: "photo", photo: SMALL, big: jpeg(60) }));
    if (game === "catch-moment") { const step = () => { hs({ t: "newround", i: 0 }); hs({ t: "go" }); }; step(); every(300, () => some().tx({ t: "shot", photo: SMALL })); }
  };
}

(async () => {
  const hosts = await seed(ROOMS * GAMES.length);
  const srv = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env: { ...process.env, PORT, JWT_SECRET: SECRET, FRONTEND_URL: `http://${BASE}`, NODE_ENV: "test", TELEGRAM_BOT_TOKEN: "", RESEND_API_KEY: "" }, stdio: ["ignore", "ignore", "inherit"] });
  let died = false; srv.on("exit", () => { died = true; if (!stopping) console.error("СЕРВЕР ВПАВ"); });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://${BASE}/api/health`)).ok) break; } catch { /* ще стартує */ } await sleep(100); }
  const cpu = () => { const f = fs.readFileSync(`/proc/${srv.pid}/stat`, "utf8").split(") ")[1].split(" "); return (Number(f[11]) + Number(f[12])) * 10; };
  const rss = () => Math.round(Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${srv.pid}/status`, "utf8"))[1]) / 1024);
  try {
    const starts = await Promise.all(GAMES.flatMap((g, gi) => Array.from({ length: ROOMS }, (_, i) => room(g, hosts[gi * ROOMS + i]))));
    await sleep(2000);
    starts.forEach((s) => s());
    await sleep(5000);
    measuring = true; const t0 = Date.now(), c0 = cpu(); let peak = 0;
    while (Date.now() - t0 < SECS * 1000 && !died) {
      const t = performance.now();
      try { await fetch(`http://${BASE}/api/health`); stats.http.push(performance.now() - t); } catch { stats.httpErr++; }
      peak = Math.max(peak, rss()); await sleep(200);
    }
    const ms = Date.now() - t0; measuring = false;
    console.log(JSON.stringify({ rooms: ROOMS * GAMES.length, guests: stats.joined, cpuPct: Math.round((cpu() - c0) / ms * 100), memMB: peak,
      guestGapMs: { p50: pct(stats.gaps, 0.5), p99: pct(stats.gaps, 0.99), max: pct(stats.gaps, 1) }, hostGapMs: { p50: pct(stats.hostGaps, 0.5), p99: pct(stats.hostGaps, 0.99) },
      httpMs: { p50: pct(stats.http, 0.5), p99: pct(stats.http, 0.99) }, httpErr: stats.httpErr, drops: stats.drops, errs: stats.errs, MBps: Math.round(stats.bytes / ms / 100) / 10 }));
  } finally { stopping = true; srv.kill("SIGKILL"); }
  process.exit(died ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
