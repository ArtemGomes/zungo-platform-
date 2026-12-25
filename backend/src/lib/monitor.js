// Моніторинг сервера для адмін-панелі: навантаження, пам'ять, затримки, люди на сайті.
// Усе зберігається лише в пам'яті процесу (останні ~година); після перезапуску історія починається заново.
// Нічого особистого не записується: відвідувачі рахуються за короткими «відбитками», які живуть 5 хвилин.
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const { monitorEventLoopDelay } = require("perf_hooks");

const STEP_MS = 5000;
const KEEP = 720;                       // 720 × 5 с = 1 година
const VISITOR_WINDOW_MS = 5 * 60 * 1000;
const DB_MIN_GAP_MS = 4000;
const SLOW_MS = 5000;                   // довші запити потрапляють у журнал сервера

// Гістограма міряє затримку таймера разом із його періодом (10 мс), тому період віднімаємо: у спокої лаг ≈ 0.
const lagMs = (ns) => (Number.isFinite(ns) ? Math.max(0, Math.round((ns / 1e6 - 10) * 10) / 10) : 0);
const readNum = (file) => { try { const v = fs.readFileSync(file, "utf8").trim(); return /^\d+$/.test(v) ? Number(v) : null; } catch { return null; } };
const readText = (file) => { try { return fs.readFileSync(file, "utf8").trim(); } catch { return null; } };

// Ліміти контейнера (Railway): пам'ять і процесор. Якщо хостинг їх не віддає, беремо параметри машини.
function limits() {
  let mem = readNum("/sys/fs/cgroup/memory.max") || readNum("/sys/fs/cgroup/memory/memory.limit_in_bytes");
  const total = os.totalmem();
  const memLimited = Boolean(mem && mem < total * 1.5);
  if (!memLimited) mem = total;
  let cores = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
  const cpu = readText("/sys/fs/cgroup/cpu.max");
  if (cpu) { const [q, p] = cpu.split(" "); if (q !== "max" && Number(q) > 0 && Number(p) > 0) cores = Number(q) / Number(p); }
  return { memBytes: mem, memLimited, cores: Math.round(cores * 100) / 100 };
}
function memUsed() {
  const cg = readNum("/sys/fs/cgroup/memory.current") || readNum("/sys/fs/cgroup/memory/memory.usage_in_bytes");
  return cg || process.memoryUsage().rss;
}

function createMonitor({ prisma, getGameStats }) {
  const lim = limits();
  const lag = monitorEventLoopDelay({ resolution: 10 }); lag.enable();
  const samples = [];
  const watchers = new Set();           // кому віддавати кожну вибірку (звіти про ігри)
  const visitors = new Map();           // відбиток -> час останнього запиту
  const salt = crypto.randomBytes(8).toString("hex");
  let win = { req: 0, err: 0, ms: 0, maxMs: 0 };
  let lastCpu = process.cpuUsage(), lastAt = Date.now();
  let db = { ms: null, ok: null, at: 0 };
  let timer = null, pinging = null;

  function middleware(req, res, next) {
    if (req.path.startsWith("/api/admin/monitor")) return next();     // щоб власні опитування не накручували цифри
    const t0 = process.hrtime.bigint();
    res.on("finish", () => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      win.req++; win.ms += ms; if (ms > win.maxMs) win.maxMs = ms;
      if (res.statusCode >= 500) win.err++;
      if (!req.path.startsWith("/api/admin")) {
        const fp = crypto.createHash("sha1").update(salt + (req.ip || "") + (req.headers["user-agent"] || "")).digest("hex").slice(0, 10);
        visitors.set(fp, Date.now());
      }
    });
    // Повільні й кинуті запити: сторінка в пам'яті їх не зберігає, а в журналі Railway час і причину видно й після перезапуску.
    // Пишемо лише розділ адреси: далі в ній бувають особисті коди.
    res.on("close", () => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      if (ms < SLOW_MS || !req.originalUrl.startsWith("/api/")) return;
      const where = req.originalUrl.split("?")[0].split("/").slice(0, 3).join("/");
      console.error(`повільний запит: ${req.method} ${where}, ${Math.round(ms)} мс, ${res.writableFinished ? `відповідь ${res.statusCode}` : "людина не дочекалася відповіді"}`);
    });
    next();
  }

  async function pingDb() {
    if (pinging) return pinging;
    if (Date.now() - db.at < DB_MIN_GAP_MS) return;
    pinging = (async () => {
      const t0 = process.hrtime.bigint();
      try {
        await prisma.$queryRaw`SELECT 1`;
        db = { ms: Math.round(Number(process.hrtime.bigint() - t0) / 1e5) / 10, ok: true, at: Date.now() };
      } catch { db = { ms: null, ok: false, at: Date.now() }; }
      pinging = null;
    })();
    return pinging;
  }

  function visitorsNow(now) {
    let n = 0;
    for (const [k, t] of visitors) { if (now - t > VISITOR_WINDOW_MS) visitors.delete(k); else n++; }
    return n;
  }

  function sample() {
    const now = Date.now(), dtMs = Math.max(1, now - lastAt);
    const cpu = process.cpuUsage(), usedUs = cpu.user - lastCpu.user + cpu.system - lastCpu.system;
    lastCpu = cpu; lastAt = now;
    const cores = usedUs / 1000 / dtMs;                        // скільки ядер зайнято
    const g = getGameStats ? getGameStats() : { total: { rooms: 0, players: 0, hosts: 0, sockets: 0 } };
    const s = {
      t: now,
      cpu: Math.round(cores / lim.cores * 1000) / 10,          // % від ліміту
      cores: Math.round(cores * 100) / 100,
      mem: memUsed(), heap: process.memoryUsage().heapUsed,
      lagMean: lagMs(lag.mean), lagP99: lagMs(lag.percentile(99)), lagMax: lagMs(lag.max),
      rps: Math.round(win.req / (dtMs / 1000) * 10) / 10, err: win.err,
      respAvg: win.req ? Math.round(win.ms / win.req * 10) / 10 : 0, respMax: Math.round(win.maxMs),
      db: db.ok && now - db.at < 20000 ? db.ms : null,
      visitors: visitorsNow(now), sockets: g.total.sockets, rooms: g.total.rooms, players: g.total.players,
    };
    lag.reset(); win = { req: 0, err: 0, ms: 0, maxMs: 0 };
    samples.push(s); if (samples.length > KEEP) samples.shift();
    for (const fn of watchers) try { fn({ ...s, memPct: s.mem / lim.memBytes * 100 }, STEP_MS / 1000); } catch { /* моніторинг не має ламатися через слухача */ }
    return s;
  }

  function alerts(cur) {
    const out = [], add = (level, text) => out.push({ level, text });
    const memPct = cur.mem / lim.memBytes * 100;
    if (memPct > 92) add("bad", `Пам'ять майже вичерпана (${Math.round(memPct)}%). Є ризик, що сервер перезапуститься.`); else if (memPct > 80) add("warn", `Пам'яті лишається мало (використано ${Math.round(memPct)}%).`);
    if (cur.cpu > 90) add("bad", `Процесор майже на межі (${Math.round(cur.cpu)}%).`); else if (cur.cpu > 70) add("warn", `Висока завантаженість процесора (${Math.round(cur.cpu)}%).`);
    if (cur.lagP99 > 250) add("bad", `Сервер відповідає із затримкою (лаг ${Math.round(cur.lagP99)} мс): ігри в реальному часі можуть гальмувати.`); else if (cur.lagP99 > 100) add("warn", `Помітна затримка циклу сервера (${Math.round(cur.lagP99)} мс).`);
    if (db.ok === false) add("bad", "База даних не відповідає."); else if (db.ms != null && db.ms > 1000) add("bad", `База відповідає дуже повільно (${Math.round(db.ms)} мс).`); else if (db.ms != null && db.ms > 300) add("warn", `База відповідає повільно (${Math.round(db.ms)} мс).`);
    const recent = samples.slice(-12).reduce((a, x) => a + x.err, 0);
    if (recent > 5) add("bad", `Помилки сервера (5xx) за останню хвилину: ${recent}.`); else if (recent > 0) add("warn", `Були помилки сервера (5xx) за останню хвилину: ${recent}.`);
    return out;
  }

  async function snapshot({ withDb = true } = {}) {
    if (withDb) await pingDb();
    if (!samples.length) sample();
    const cur = samples[samples.length - 1];
    // Поточна затримка бази показується навіть між вибірками.
    const now = Date.now();
    const live = Object.assign({}, cur, { db: db.ok && now - db.at < 20000 ? db.ms : null, visitors: visitorsNow(now) });
    return {
      now, uptimeSec: Math.round(process.uptime()), node: process.version, stepSec: STEP_MS / 1000,
      limits: lim, dbOk: db.ok, current: live,
      games: getGameStats ? getGameStats() : { total: {}, byGame: {} },
      alerts: alerts(live), history: samples,
    };
  }

  return {
    middleware, snapshot, sample, pingDb,
    onSample(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    start() { if (!timer) { timer = setInterval(sample, STEP_MS); timer.unref(); } },
    stop() { if (timer) clearInterval(timer); timer = null; lag.disable(); },
  };
}

module.exports = { createMonitor };
