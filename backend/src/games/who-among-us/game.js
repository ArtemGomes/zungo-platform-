// «Хто серед нас»: на вході гість пише ім'я й один факт про себе. Далі на екрані чийсь факт і чотири імені:
// гості вибирають на телефоні, чий він. За правильну відповідь 100 балів, автор факту отримує 100 за сам факт.
// Анкети приходять зі свята (таблиця EventGuest) або, у швидкій грі без свята, прямо з телефона в пам'ять.
// Автора факту НІКОЛИ не надсилаємо на екран до розкриття: екран бачить увесь зал.
const crypto = require("crypto");

const PICK_MS = 3500, FACT_MS = 20000, LAST_CALL_MS = 2500, DRUM_MS = 2800;
const OPTIONS = 4, MIN_GUESTS = 3, POINTS = 100;
const PHASES = ["lobby", "pick", "fact", "drum", "reveal", "board"];
const events = new Map();              // id свята -> Map(id гостя -> анкета), спільна для відкритих кімнат цього свята

const hash = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const line = (s, max) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const profile = (g) => ({ gid: g.id, name: g.name, fact: g.fact, canPick: g.canPick, hidden: g.hidden, secretHash: g.secretHash });
function shuffle(list) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const k = crypto.randomInt(i + 1); [a[i], a[k]] = [a[k], a[i]]; } return a; }

async function loadGuests(prisma, eventId) {
  const list = await prisma.eventGuest.findMany({ where: { timingId: eventId }, select: { id: true, name: true, fact: true, canPick: true, hidden: true, secretHash: true } });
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

const card = (p) => (p.card && !p.card.gone && !p.card.hidden ? p.card : null); // hidden — ведучий прибрав анкету
const here = (r) => [...r.players.values()].filter((p) => card(p) && (p.bot || p.ws));
const byKey = (r, key) => [...r.players.values()].find((p) => p.key === key) || null;
// canPick: false лишилося в анкет, де гість колись попросив не показувати його факт.
const fresh = (r) => here(r).filter((p) => p.card.canPick && p.card.fact && !r.used.has(p.key));
const voters = (r) => here(r).filter((p) => p.key !== r.author);

function endRound(r, note) { r.phase = "lobby"; r.author = null; r.fact = ""; r.wall = []; r.options = []; r.result = null; r.note = note || ""; }

function startRound(r, now) {
  const people = here(r), pool = fresh(r);
  if (people.length < MIN_GUESTS) return endRound(r, "Потрібно щонайменше троє гостей у грі.");
  if (!pool.length) { r.phase = "board"; r.note = "Усі факти вже показали."; return; }
  const a = pool[crypto.randomInt(pool.length)];
  r.used.add(a.key);
  // Поруч ставимо різні імена: дві «Олі» в одному запитанні лише заплутають.
  const names = new Set([a.card.name.toLowerCase()]), others = [], same = [];
  for (const p of shuffle(people.filter((x) => x !== a))) { const n = p.card.name.toLowerCase(); if (names.has(n)) same.push(p); else { names.add(n); others.push(p); } }
  const four = shuffle([a, ...others.concat(same).slice(0, OPTIONS - 1)]);
  r.round++; r.phase = "pick"; r.endAt = now + PICK_MS; r.note = ""; r.author = a.key; r.fact = a.card.fact; r.result = null; r.closing = false;
  r.wall = people.map((p) => ({ key: p.key, name: p.card.name }));
  r.options = four.map((p) => ({ key: p.key, name: p.card.name }));
  for (const p of r.players.values()) { p.pick = null; p.pickAt = 0; p.won = 0; }
}
function openFact(r, now) {
  r.phase = "fact"; r.openedAt = now; r.endAt = now + FACT_MS;
  for (const p of r.players.values()) if (p.bot && p.key !== r.author) { p.pick = r.options[crypto.randomInt(r.options.length)].key; p.pickAt = now; if (p.pick === p.key) p.pick = r.author; }
}
function toDrum(r, now) { r.phase = "drum"; r.endAt = now + DRUM_MS; }
function reveal(r) {
  const right = [], votes = {};
  let total = 0;
  for (const p of r.players.values()) {
    if (p.pick) { total++; votes[p.pick] = (votes[p.pick] || 0) + 1; p.spent += Math.max(0, p.pickAt - r.openedAt); }
    if (p.pick && p.pick === r.author) { p.score += POINTS; p.won = POINTS; right.push(p); }
  }
  const a = byKey(r, r.author);
  if (a) { a.score += POINTS; a.won = POINTS; }   // автор не вгадує, тож отримує бали за свій факт
  right.sort((x, y) => x.pickAt - y.pickAt);
  r.phase = "reveal";
  r.result = { key: r.author, name: (r.options.find((o) => o.key === r.author) || {}).name || "", votes, count: right.length, total, fast: right.slice(0, 3).map((p) => (p.card ? p.card.name : p.name)) };
}
// За однакових балів вище той, хто відповідав швидше.
const ranking = (r) => [...r.players.values()].filter((p) => p.card && p.score > 0).sort((a, b) => b.score - a.score || a.spent - b.spent);

const BOTS = ["Оля", "Тарас", "Марта", "Ігор", "Софія", "Денис", "Ірина", "Павло", "Катя", "Роман", "Юля", "Андрій", "Настя", "Максим", "Ліля", "Богдан", "Віра", "Остап"];
const BOT_FACTS = ["Одного разу застряг у ліфті з ведучим новин", "Умію свистіти гімн", "Тричі складав іспит з водіння", "Маю вдома чотирьох котів", "Перемагав у конкурсі з поїдання вареників", "Боюся метеликів", "Проспав власний день народження"];
function addBots(r, n) {
  for (let i = 0; i < n && r.players.size < module.exports.maxPlayers; i++) {
    const id = "bot" + crypto.randomBytes(3).toString("hex"), k = r.bots++;
    r.players.set(id, { id, name: BOTS[k % BOTS.length], hue: (k * 47) % 360, ws: null, last: 0, bot: true, ...module.exports.createPlayer(r), key: id,
      card: { gid: null, name: BOTS[k % BOTS.length], fact: BOT_FACTS[k % BOT_FACTS.length], canPick: true, hidden: false } });
  }
}
const fields = () => ({ phase: "lobby", round: 0, author: null, fact: "", wall: [], options: [], used: new Set(), endAt: 0, openedAt: 0, closing: false, result: null, note: "", bots: 0 });

module.exports = {
  id: "who-among-us",
  maxPlayers: 300,
  maxPayload: 65000,        // телефони, відкриті ще до версії без селфі, досі надсилають фото: приймаємо повідомлення, а фото ігноруємо
  syncGuest, dropGuest,

  // Переїзд кімнати під час оновлення сайту (../handoff.js): анкети свята беремо з бази.
  async unpack(r, photos, { prisma }) {
    // Кімната з попередньої версії гри (запитання «так» чи «ні»): бали лишаємо, раунд починаємо заново.
    if (!PHASES.includes(r.phase) || !r.options) {
      Object.assign(r, fields());
      for (const p of r.players.values()) Object.assign(p, { won: 0, pick: null, pickAt: 0, spent: 0 });
    }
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
  createState: (extra) => ({ eventId: (extra && extra.eventId) || null, title: (extra && extra.title) || "", ...fields() }),
  createPlayer: () => ({ key: null, card: null, score: 0, won: 0, pick: null, pickAt: 0, spent: 0 }),
  stage: (r) => (r.phase === "lobby" ? "wait" : r.phase === "reveal" || r.phase === "board" ? "end" : "play"),
  joinedInfo: (r) => ({ phase: r.phase, event: Boolean(r.eventId) }),

  onJoin(r, p, m) {
    if (r.eventId) {
      const list = events.get(r.eventId), h = m.guest ? hash(m.guest) : "";
      const g = h && list ? [...list.values()].find((x) => x.secretHash === h) : null;
      p.card = g || null; p.key = g ? g.gid : null;
      if (!g) return;
      p.name = g.name.slice(0, 14);
      // Той самий гість з іншої вкладки: переносимо його бали й відповідь.
      for (const [id, q] of r.players) if (q !== p && q.key === p.key) { Object.assign(p, { score: q.score, won: q.won, pick: q.pick, pickAt: q.pickAt, spent: q.spent }); r.players.delete(id); }
      return;
    }
    p.key = p.id;
    // Прибраний ведучим гість не повертається, просто перезавантаживши сторінку.
    const fact = line(m.fact, 140), name = line(m.full || m.name, 24);
    if (fact && name) p.card = { gid: null, name, fact, canPick: m.canPick !== false, hidden: Boolean(p.card && p.card.hidden) };
  },

  onPlayerMessage(r, p, m) {
    if (!card(p) || m.t !== "pick" || r.phase !== "fact") return;
    if (p.key === r.author || m.key === p.key || !r.options.some((o) => o.key === m.key)) return;
    if (p.pick !== m.key) { p.pick = m.key; p.pickAt = Date.now(); }
  },

  onHostMessage(r, m, api) {
    const now = Date.now();
    if (m.t === "round" && ["lobby", "reveal", "board"].includes(r.phase)) startRound(r, now);
    else if (m.t === "skip" && ["pick", "fact"].includes(r.phase)) startRound(r, now);   // невдалий факт: одразу беремо інший
    else if (m.t === "close" && r.phase === "fact") toDrum(r, now);
    else if (m.t === "board" && r.phase === "reveal") { r.phase = "board"; r.note = ""; api.emit({ type: "game_finished", userId: r.hostUserId, players: [...r.players.values()].filter((p) => !p.bot).length }); }
    else if (m.t === "cancel" && r.phase !== "lobby") endRound(r);
    else if (m.t === "reset") { endRound(r); r.round = 0; r.used.clear(); for (const p of r.players.values()) { p.score = 0; p.won = 0; p.spent = 0; p.pick = null; } }
    else if (m.t === "kick" && typeof m.key === "string") { const p = byKey(r, m.key); if (p && p.bot) r.players.delete(p.id); else if (p && p.card) p.card.hidden = true; }
    else if (m.t === "bot" && !r.eventId) addBots(r, Math.max(1, Math.min(20, Number(m.n) || 1)));
    else if (m.t === "nobots") { for (const [id, p] of r.players) if (p.bot) r.players.delete(id); if (r.phase !== "lobby") endRound(r); }
  },

  tick(r, now) {
    if (["pick", "fact", "drum"].includes(r.phase)) {
      // Автор просто вийшов — раунд триває. А якщо його анкету прибрали чи видалили, факт на екрані не лишаємо.
      const a = byKey(r, r.author);
      if (a && !card(a)) { endRound(r, "Цей факт прибрано. Покажіть наступний."); return false; }
    }
    if (r.phase === "pick" && now >= r.endAt) openFact(r, now);
    else if (r.phase === "fact") {
      // Усі відповіли: лишаємо мить, щоб передумати, і не чекаємо кінця таймера.
      const all = voters(r).every((p) => p.pick);
      if (!all) r.closing = false;
      else if (!r.closing) { r.closing = true; r.endAt = Math.min(r.endAt, Math.max(now, r.openedAt + 3000) + LAST_CALL_MS); }
      if (now >= r.endAt) toDrum(r, now);
    } else if (r.phase === "drum" && now >= r.endAt) reveal(r);
    return false;
  },

  hostState(r, now) {
    const guests = here(r), lobby = r.phase === "lobby", chosen = new Set(r.options.map((o) => o.key));
    return {
      phase: r.phase, round: r.round, title: r.title, note: r.note, fact: r.fact, event: Boolean(r.eventId), online: guests.length,
      left: Math.max(0, Math.ceil((r.endAt - now) / 1000)), factsLeft: fresh(r).length,
      // Стіна імен: у лобі всі, хто в грі; під час вибору гаснуть усі, крім чотирьох.
      wall: lobby ? guests.map((p) => ({ key: p.key, name: p.card.name, on: true })) : r.phase === "pick" ? r.wall.map((w) => ({ ...w, on: chosen.has(w.key) })) : [],
      options: r.options, answered: r.phase === "fact" ? voters(r).filter((p) => p.pick).length : 0, voters: r.phase === "fact" ? voters(r).length : 0,
      result: r.phase === "reveal" ? r.result : null, top: r.phase === "board" ? ranking(r).slice(0, 5).map((p) => ({ name: p.card.name, score: p.score })) : null,
    };
  },

  // Місця рахуємо раз на розсилку, а не для кожного гостя.
  shared: (r) => (r.phase === "board" ? new Map(ranking(r).map((p, i) => [p.id, i + 1])) : null),

  playerState(r, p, now, places) {
    const c = card(p);
    if (!c) return { phase: r.phase, need: !p.card || Boolean(p.card.gone), removed: Boolean(p.card && p.card.hidden) };
    const s = { phase: r.phase, round: r.round, name: c.name, me: p.key, score: p.score };
    if (["pick", "fact", "drum"].includes(r.phase)) Object.assign(s, { you: p.key === r.author, fact: r.fact, pick: p.pick });
    if (r.phase === "fact") Object.assign(s, { options: r.options, left: Math.max(0, Math.ceil((r.endAt - now) / 1000)) });
    if (r.phase === "drum" && p.pick) s.picked = (r.options.find((o) => o.key === p.pick) || {}).name;
    if (r.phase === "reveal" && r.result) Object.assign(s, { who: r.result.name, won: p.won, was: p.key === r.result.key, pick: p.pick, fact: r.fact });
    if (r.phase === "board" && places) s.place = places.get(p.id) || 0;
    return s;
  },
};
