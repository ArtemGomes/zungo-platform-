// «Хто серед нас»: на екрані стіна облич гостей, одного з них таємно загадано. Кожен відповідає на запитання про себе
// («так» чи «ні»), і гаснуть усі, хто відповів інакше, ніж загаданий. Угадати можна будь-коли, але лише раз за раунд.
// Анкети (селфі + факт) приходять зі свята (таблиця EventGuest) або, у швидкій грі без свята, прямо з телефона в пам'ять.
// Загадану людину НІКОЛИ не надсилаємо на екран до розкриття: екран бачить увесь зал.
const crypto = require("crypto");

const ASK_MS = 12000, EXTRA_MS = 6000, VOTE_MS = 15000, DRUM_MS = 3500, DIM_MS = 2600;
const GONE_MS = 25000;                 // скільки чекати загаданого, якщо в нього зник зв'язок
const FINALISTS = 3;
const PHOTO_TTL_MS = 24 * 3600 * 1000;
const CACHE_MAX = 1500;
const photos = new Map();              // ключ -> { buf, at }; фото швидкої гри та кеш фото з бази
const events = new Map();              // id свята -> Map(id гостя -> анкета), спільна для відкритих кімнат цього свята
const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of photos) if (now - v.at > PHOTO_TTL_MS) photos.delete(k); }, 10 * 60 * 1000);
sweep.unref();

function cachePhoto(key, buf) { if (photos.size >= CACHE_MAX) photos.delete(photos.keys().next().value); photos.set(key, { buf, at: Date.now() }); }
const getPhoto = (key) => { const v = photos.get(String(key)); return v ? v.buf : null; };
function decode(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m || m[1].length > 60000) return null;
  const buf = Buffer.from(m[1], "base64");
  return buf.length >= 100 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? buf : null;
}
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const line = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const profile = (g) => ({ gid: g.id, name: g.name, fact: g.fact, canPick: g.canPick, hidden: g.hidden, photo: `${g.id}.${g.photoRev}`, secretHash: g.secretHash });

async function loadGuests(prisma, eventId) {
  const list = await prisma.eventGuest.findMany({ where: { timingId: eventId }, select: { id: true, name: true, fact: true, canPick: true, hidden: true, photoRev: true, secretHash: true } });
  // Якщо свято вже відкрите в іншій кімнаті, оновлюємо ту саму мапу, щоб обидві бачили зміни.
  if (!events.has(eventId)) events.set(eventId, new Map());
  list.forEach((g) => syncGuest(eventId, g));
  return events.get(eventId);
}
// Анкету змінили або додали під час гри.
function syncGuest(eventId, g) {
  const list = events.get(eventId); if (!list) return;
  const old = list.get(g.id);
  if (old) Object.assign(old, profile(g)); else list.set(g.id, profile(g));
}
function dropGuest(eventId, gid) { const list = events.get(eventId); const g = list && list.get(gid); if (g) { g.gone = true; list.delete(gid); } }

// Учасник раунду: справжній гість в мережі з анкетою (або тестовий).
const card = (p) => (p.card && !p.card.gone && !p.card.hidden ? p.card : null); // hidden — ведучий прибрав анкету
const here = (r) => [...r.players.values()].filter((p) => card(p) && (p.bot || p.ws));
const byKey = (r, key) => [...r.players.values()].find((p) => p.key === key) || null;
const points = (asked) => Math.max(200, 500 - 100 * Math.max(0, asked - 1));

function endRound(r, note) { r.phase = "lobby"; r.hidden = null; r.alive = new Set(); r.note = note || ""; r.wall = []; }

function startRound(r) {
  const people = here(r);
  const pool = people.filter((p) => p.card.canPick && p.card.fact);
  if (people.length < 3 || !pool.length) { r.note = people.length < 3 ? "Потрібно щонайменше троє гостей у грі." : "Немає кого загадати: усі зняли згоду або анкети приховано."; return; }
  const fresh = pool.filter((p) => !r.used.has(p.key));
  const from = fresh.length ? fresh : pool;
  if (!fresh.length) r.used.clear();
  const h = from[crypto.randomInt(from.length)];
  r.used.add(h.key);
  r.round++; r.phase = "fact"; r.note = ""; r.hidden = h.key; r.fact = h.card.fact; r.asked = 0; r.done = []; r.stat = null; r.result = null;
  r.wall = people.map((p) => ({ key: p.key, name: p.card.name, photo: p.card.photo }));
  r.alive = new Set(r.wall.map((w) => w.key));
  for (const p of r.players.values()) { p.ans = null; p.bet = null; }
}
function ask(r, text, now) {
  const q = line(text, 120); if (!q) return;
  r.phase = "question"; r.q = q; r.endAt = now + ASK_MS; r.extended = false; r.stat = null; r.note = "";
  for (const p of r.players.values()) p.ans = p.bot ? (Math.random() < 0.5) : null;
}
function closeQuestion(r, now) {
  const h = byKey(r, r.hidden);
  if (!h || h.ans == null) {
    // Не видаємо, хто саме мовчить: просто додаємо часу, а потім знімаємо запитання.
    if (!r.extended) { r.extended = true; r.endAt = now + EXTRA_MS; return; }
    r.phase = "fact"; r.note = "Замало відповідей, це запитання не рахується."; return;
  }
  let yes = 0, all = 0;
  for (const p of here(r)) if (p.ans != null) { all++; if (p.ans) yes++; }
  const out = [];
  for (const key of r.alive) { const p = byKey(r, key); if (p && key !== r.hidden && p.ans != null && p.ans !== h.ans) out.push(key); }
  out.forEach((k) => r.alive.delete(k));
  r.asked++; r.done.push(r.q);
  r.stat = { q: r.q, yes: all ? Math.round((yes / all) * 100) : 0, out: out.length };
  r.phase = "dim"; r.endAt = now + DIM_MS;
  for (const p of r.players.values()) if (p.bot && !p.bet && p.key !== r.hidden && Math.random() < 0.04) placeBet(r, p, [...r.alive][crypto.randomInt(r.alive.size)]);
}
function placeBet(r, p, key) {
  if (p.bet || p.key === r.hidden || !r.alive.has(key) || key === p.key) return;
  p.bet = { key, pts: r.phase === "final" ? 100 : points(r.asked), final: r.phase === "final" };
}
function startFinal(r, now) {
  r.phase = "final"; r.endAt = now + VOTE_MS;
  for (const p of r.players.values()) if (p.bot && !p.bet) placeBet(r, p, [...r.alive][crypto.randomInt(r.alive.size)]);
}
function reveal(r) {
  const h = byKey(r, r.hidden), w = r.wall.find((x) => x.key === r.hidden);
  const winners = [];
  for (const p of r.players.values()) if (p.bet && p.bet.key === r.hidden) { p.score += p.bet.pts; p.won = p.bet.pts; winners.push({ name: p.card ? p.card.name : p.name, pts: p.bet.pts }); } else p.won = 0;
  if (h) { h.score += 200; h.won = 200; }   // за те, що не видав себе
  winners.sort((a, b) => b.pts - a.pts);
  r.phase = "reveal"; r.result = { key: r.hidden, name: w ? w.name : "", photo: w ? w.photo : null, winners: winners.slice(0, 6), count: winners.length, bets: [...r.players.values()].filter((p) => p.bet).length };
}
const top = (r, n) => [...r.players.values()].filter((p) => p.card && p.score > 0).sort((a, b) => b.score - a.score).slice(0, n);

const BOTS = ["Оля", "Тарас", "Марта", "Ігор", "Софія", "Денис", "Ірина", "Павло", "Катя", "Роман", "Юля", "Андрій", "Настя", "Максим", "Ліля", "Богдан", "Віра", "Остап"];
const BOT_FACTS = ["Одного разу застряг у ліфті з ведучим новин", "Умію свистіти гімн", "Тричі складав іспит з водіння", "Маю вдома чотирьох котів", "Перемагав у конкурсі з поїдання вареників", "Боюся метеликів", "Проспав власний день народження"];
function addBots(r, n) {
  for (let i = 0; i < n && r.players.size < module.exports.maxPlayers; i++) {
    const id = "bot" + crypto.randomBytes(3).toString("hex"), k = r.bots++;
    r.players.set(id, { id, name: BOTS[k % BOTS.length], hue: (k * 47) % 360, ws: null, last: 0, bot: true, ...module.exports.createPlayer(r), key: id,
      card: { gid: null, name: BOTS[k % BOTS.length], fact: BOT_FACTS[k % BOT_FACTS.length], canPick: true, hidden: false, photo: null } });
  }
}

module.exports = {
  id: "who-among-us",
  maxPlayers: 300,
  maxPayload: 65000,        // селфі у швидкій грі приходить повідомленням
  getPhoto, cachePhoto, syncGuest, dropGuest,

  // Переїзд кімнати під час оновлення сайту (../handoff.js): фото швидкої гри живуть у пам'яті, анкети свята беремо з бази.
  pack(copy) {
    const keys = new Set([...copy.players.values()].map((p) => p.card).concat(copy.wall, copy.result || []).map((x) => x && x.photo).filter(Boolean));
    return [...keys].filter((k) => photos.has(k)).map((k) => [k, photos.get(k).buf]);
  },
  async unpack(r, list, { prisma }) {
    for (const [k, buf] of list) cachePhoto(k, buf);
    if (!r.eventId) return;
    const map = await loadGuests(prisma, r.eventId);
    for (const p of r.players.values()) if (p.card && p.card.gid) { const g = map.get(p.card.gid); if (g) p.card = g; else p.card.gone = true; }
  },

  async prepare(m, userId, { prisma }) {
    if (!m.event) return {};
    const t = await prisma.timing.findFirst({ where: { id: String(m.event), userId } });
    if (!t) return { error: "Свято не знайдено. Поверніться до списку й оберіть інше." };
    await loadGuests(prisma, t.id);
    return { eventId: t.id, title: t.title };
  },
  prepareDemo: () => ({}),
  createState: (extra) => ({ eventId: (extra && extra.eventId) || null, title: (extra && extra.title) || "", phase: "lobby", round: 0, hidden: null, fact: "", q: "", asked: 0, done: [], alive: new Set(), wall: [], used: new Set(), endAt: 0, extended: false, stat: null, result: null, note: "", bots: 0, hiddenOff: 0 }),
  createPlayer: () => ({ key: null, card: null, score: 0, won: 0, ans: null, bet: null, list: false }),
  stage: (r) => (r.phase === "lobby" ? "wait" : r.phase === "reveal" || r.phase === "board" ? "end" : "play"),
  joinedInfo: (r) => ({ phase: r.phase, event: Boolean(r.eventId) }),

  onJoin(r, p, m) {
    if (r.eventId) {
      const list = events.get(r.eventId), h = m.guest ? hash(m.guest) : "";
      const g = h && list ? [...list.values()].find((x) => x.secretHash === h) : null;
      p.card = g || null; p.key = g ? g.gid : null;
      if (!g) return;
      p.name = g.name.slice(0, 14);
      // Той самий гість з іншої вкладки: переносимо його бали й роль у раунді.
      for (const [id, q] of r.players) if (q !== p && q.key === p.key) { Object.assign(p, { score: q.score, won: q.won, ans: q.ans, bet: q.bet }); r.players.delete(id); }
      return;
    }
    p.key = p.id;
    if (m.photo) {
      const buf = decode(m.photo), fact = line(m.fact, 140), name = line(m.name, 24);
      if (buf && fact && name) { const photo = crypto.randomBytes(12).toString("hex"); cachePhoto(photo, buf); p.card = { gid: null, name, fact, canPick: m.canPick !== false, hidden: false, photo }; }
    }
  },

  onPlayerMessage(r, p, m) {
    if (!card(p)) return;
    if (m.t === "ans" && r.phase === "question" && typeof m.yes === "boolean") p.ans = m.yes;
    else if (m.t === "bet" && typeof m.key === "string" && ["fact", "question", "dim", "final"].includes(r.phase)) placeBet(r, p, m.key);
    else if (m.t === "list") p.list = true;
  },

  onHostMessage(r, m, api) {
    const now = Date.now();
    if (m.t === "round" && ["lobby", "reveal", "board"].includes(r.phase)) startRound(r);
    else if (m.t === "ask" && r.phase === "fact") ask(r, m.q, now);
    else if (m.t === "close" && r.phase === "question") { r.extended = true; closeQuestion(r, now); }
    else if (m.t === "final" && r.phase === "fact" && r.asked > 0) { if (r.alive.size > 1) startFinal(r, now); else { r.phase = "drum"; r.endAt = now + DRUM_MS; } }
    else if (m.t === "closefinal" && r.phase === "final") { r.phase = "drum"; r.endAt = now + DRUM_MS; }
    else if (m.t === "board" && r.phase === "reveal") { r.phase = "board"; api.emit({ type: "game_finished", userId: r.hostUserId, players: [...r.players.values()].filter((p) => !p.bot).length }); }
    else if (m.t === "cancel" && r.phase !== "lobby") endRound(r);
    else if (m.t === "reset") { endRound(r); r.round = 0; r.used.clear(); for (const p of r.players.values()) { p.score = 0; p.won = 0; } }
    else if (m.t === "kick" && typeof m.key === "string") { const p = byKey(r, m.key); if (p && p.bot) r.players.delete(p.id); else if (p && p.card) p.card.hidden = true; }
    else if (m.t === "bot" && !r.eventId) addBots(r, Math.max(1, Math.min(20, Number(m.n) || 1)));
    else if (m.t === "nobots") { for (const [id, p] of r.players) if (p.bot) r.players.delete(id); if (r.phase !== "lobby") endRound(r); }
  },

  tick(r, now) {
    const playing = ["fact", "question", "dim", "final"].includes(r.phase);
    if (playing) {
      const h = byKey(r, r.hidden);
      if (h && (h.bot || h.ws) && card(h)) r.hiddenOff = 0;
      else if (!h || !card(h)) { endRound(r, "Загаданий гість вийшов із гри. Почніть новий раунд."); return false; }
      else if (!r.hiddenOff) r.hiddenOff = now;
      else if (now - r.hiddenOff > GONE_MS) { r.hiddenOff = 0; endRound(r, "Загаданий гість вийшов із гри. Почніть новий раунд."); return false; }
    }
    if (r.phase === "question") {
      const waiting = here(r).filter((p) => r.alive.has(p.key) && p.ans == null).length;
      if (now >= r.endAt || (!waiting && now > r.endAt - ASK_MS + 3000)) closeQuestion(r, now);
    } else if (r.phase === "dim" && now >= r.endAt) r.phase = "fact";
    else if (r.phase === "final") {
      const left = here(r).filter((p) => !p.bet && p.key !== r.hidden && !(r.alive.size === 2 && r.alive.has(p.key))).length;
      if (now >= r.endAt || (!left && now > r.endAt - VOTE_MS + 4000)) { r.phase = "drum"; r.endAt = now + DRUM_MS; }
    } else if (r.phase === "drum" && now >= r.endAt) reveal(r);
    return false;
  },

  hostState(r, now) {
    const people = [...r.players.values()];
    const lobby = r.phase === "lobby";
    const votes = {};
    if (["final", "drum", "reveal"].includes(r.phase)) for (const p of people) if (p.bet && p.bet.final) votes[p.bet.key] = (votes[p.bet.key] || 0) + 1;
    return {
      phase: r.phase, round: r.round, title: r.title, note: r.note, fact: r.fact, q: r.q, asked: r.asked, done: r.done, stat: r.stat, event: Boolean(r.eventId),
      online: here(r).length, left: Math.max(0, Math.ceil((r.endAt - now) / 1000)),
      wall: lobby ? here(r).map((p) => ({ key: p.key, name: p.card.name, photo: p.card.photo, on: true })) : r.wall.map((w) => ({ ...w, on: r.alive.has(w.key) })),
      answered: r.phase === "question" ? here(r).filter((p) => p.ans != null).length : 0, bets: people.filter((p) => p.bet).length, votes, finalists: FINALISTS,
      result: r.phase === "reveal" ? r.result : null, top: r.phase === "board" ? top(r, 5).map((p) => ({ name: p.card.name, photo: p.card.photo, score: p.score })) : null,
    };
  },

  playerState(r, p, now) {
    const c = card(p);
    if (!c) return { phase: r.phase, need: !p.card || Boolean(p.card.gone), removed: Boolean(p.card && p.card.hidden) };
    const running = ["fact", "question", "dim", "final", "drum"].includes(r.phase);
    const you = running && p.key === r.hidden;
    const inRound = r.wall.some((w) => w.key === p.key);
    const s = { phase: r.phase, round: r.round, name: c.name, photo: c.photo, score: p.score, you, inRound, on: r.alive.has(p.key), fact: running ? r.fact : "", q: r.phase === "question" ? r.q : "", ans: p.ans,
      left: Math.max(0, Math.ceil((r.endAt - now) / 1000)), pts: r.phase === "final" ? 100 : points(r.asked), alive: r.alive.size,
      bet: p.bet ? { name: (r.wall.find((w) => w.key === p.bet.key) || {}).name || "", out: running && !r.alive.has(p.bet.key), pts: p.bet.pts } : null };
    if (r.phase === "reveal" && r.result) { s.who = r.result.name; s.whoPhoto = r.result.photo; s.won = p.won; s.was = p.key === r.result.key; }
    // Список облич надсилаємо на запит, а не постійно: на 200 гостей це забагато даних.
    if (running && (p.list || (r.phase === "final" && r.alive.size <= 10))) { p.list = false; s.cands = r.wall.filter((w) => r.alive.has(w.key) && w.key !== p.key); }
    return s;
  },
};
