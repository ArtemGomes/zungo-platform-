// Звіт про одну проведену гру: скільки людей було, хто дійшов до кінця, хто зник посеред гри і як почувався сервер.
// Лежить у кімнаті (room.report) і переїжджає разом із нею під час оновлення сайту. Імен гостей тут немає, лише лічильники.
// Час тримаємо в секундах: мілісекунди в стані кімнати рушій зсуває після переїзду (shiftTimes у engine.js).
const crypto = require("crypto");

const BLINK_SEC = 30;      // хто зник за стільки секунд до кінця, вважаємо, що дійшов: телефон міг погаснути на фіналі
const GUESTS_MAX = 5000;   // запобіжник від нескінченних нових входів в одну кімнату
// Етапи гри: wait — збираємось, play — граємо, end — фінал, free — гра без раундів (стіна, ялинка): триває, поки відкрита.
const sec = (ms = Date.now()) => Math.floor(ms / 1000);

function create(stage) {
  return { id: crypto.randomUUID(), startedAt: sec(), playedAt: stage === "free" ? sec() : null, endedAt: null, stage: stage === "free" ? "free" : "wait",
    rounds: 0, roundsDone: 0, guests: new Map(), on: 0, peak: 0, moves: 0, srv: null };
}
const running = (rep) => rep.stage === "play" || rep.stage === "free";

// Гість увійшов або повернувся. prev — ключ із його телефона: гра могла прибрати його зі списку, а це та сама людина.
function join(rep, player, prev, ws) {
  const id = player.guest || (typeof prev === "string" && rep.guests.has(prev) ? prev : player.id);
  let g = rep.guests.get(id);
  if (!g) {
    if (rep.guests.size >= GUESTS_MAX) return;
    g = { off: -1, seq: 0, in: false, st: "", back: false, over: false, moved: false };
    rep.guests.set(id, g);
  }
  // Телефон запам'ятає новий ключ гравця, тож за ним теж треба знаходити цю людину.
  if (id !== player.id) rep.guests.set(player.id, g);
  player.guest = id;
  if (g.off !== 0) { rep.on++; if (g.off > 0 && g.in && !g.moved) g.back = true; }
  g.off = 0; g.over = false; g.moved = false; ws.guest = id; ws.guestSeq = ++g.seq;
  if (running(rep)) g.in = true;
  if (rep.on > rep.peak) rep.peak = rep.on;
}
// З'єднання закрилося. over — для цієї людини гра вже скінчилась (вибула), вихід не рахуємо як «посеред гри».
function leave(rep, ws, over) {
  const g = ws.guest && rep.guests.get(ws.guest);
  if (!g || g.off !== 0 || g.seq !== ws.guestSeq) return; // людина вже підключилася заново
  g.off = sec(); g.over = Boolean(over); rep.on--;
}

const people = (rep) => new Set(rep.guests.values()); // одна людина може мати кілька ключів
const stayed = (g, end) => g.off === 0 || g.over || g.off >= end - BLINK_SEC;

function setStage(rep, stage) {
  if (stage === rep.stage || rep.stage === "free") return;
  const was = rep.stage; rep.stage = stage;
  if (stage === "play") {
    rep.rounds++; rep.playedAt = rep.playedAt || sec();
    for (const g of people(rep)) if (g.off === 0) g.in = true;
  } else if (was === "play") {
    for (const g of people(rep)) if (g.in) { g.st = stayed(g, sec()) ? "done" : "left"; g.in = false; }
    if (stage === "end") rep.roundsDone++;
  }
}

// Кімната щойно переїхала на новий сервер: усі з'єднання обірвалися, люди підключаться знову.
function moved(rep) {
  rep.moves++; rep.on = 0;
  for (const g of people(rep)) if (g.off === 0) { g.off = sec(); g.moved = true; } // цей обрив не через гостя
}

// Вибірка моніторингу сервера (кожні 5 с), поки гра відкрита. Пороги ті самі, що у вкладці «Сервер».
function addServer(rep, s, stepSec) {
  const v = rep.srv = rep.srv || { n: 0, cpu: 0, cpuMax: 0, memMax: 0, lagMax: 0, dbMax: null, err: 0, players: 0, slow: 0, bad: 0 };
  v.n++; v.cpu += s.cpu; v.err += s.err;
  v.cpuMax = Math.max(v.cpuMax, s.cpu); v.memMax = Math.max(v.memMax, s.memPct); v.lagMax = Math.max(v.lagMax, s.lagP99); v.players = Math.max(v.players, s.players);
  if (s.db != null) v.dbMax = Math.max(v.dbMax || 0, s.db);
  if (s.lagP99 > 250 || s.cpu > 90 || s.memPct > 92) v.bad += stepSec;
  else if (s.lagP99 > 100 || s.cpu > 70 || s.memPct > 80) v.slow += stepSec;
}

const date = (s) => (s ? new Date(s * 1000) : null);
const round1 = (n) => Math.round(n * 10) / 10;
function summary(rep) {
  const end = rep.endedAt || sec(), all = people(rep);
  let finished = 0, leftMid = 0, returned = 0;
  for (const g of all) {
    const st = g.in ? (stayed(g, end) ? "done" : "left") : g.st;
    if (st === "done") finished++; else if (st === "left") leftMid++;
    if (g.back) returned++;
  }
  const v = rep.srv;
  return { id: rep.id, startedAt: date(rep.startedAt), playedAt: date(rep.playedAt), endedAt: date(rep.endedAt),
    guests: all.size, peak: rep.peak, finished, leftMid, returned,
    rounds: rep.stage === "free" ? null : rep.rounds, roundsDone: rep.stage === "free" ? null : rep.roundsDone,
    server: v && { cpuAvg: round1(v.cpu / v.n), cpuMax: v.cpuMax, memMax: round1(v.memMax), lagMax: v.lagMax, dbMax: v.dbMax, errors: v.err, players: v.players, slowSec: v.slow, badSec: v.bad, moves: rep.moves } };
}

module.exports = { create, join, leave, setStage, moved, addServer, summary, sec, BLINK_SEC };
