// «Лови мить»: ведучий вмикає пісню, у ній звучить слово-підказка (вино, руки вгору, діджей…),
// і гості мають швидко зняти селфі на цю тему. Фото з'являються на великому екрані по порядку надходження,
// Два варіанти на вибір ведучого (elim): none — ніхто не вибуває, усі грають до кінця; last — вибуває той, хто надіслав фото
// останнім або не встиг (ведучий бачить це перед кінцем раунду й може змінити). Наприкінці — галерея вечора й приз глядацьких симпатій.
// Усе спільне (кімнати, доступ, демо, вебсокет) робить ../engine.js.
// Режим «photo» («Повтори фото»): гості повторюють фото-приклад ведучого; уся його логіка в ./repeat.js.
// Фото живуть лише в пам'яті сервера (не в базі й не на диску) і видаляються через добу.
const crypto = require("crypto");
const repeat = require("./repeat");
const { listExamples } = require("../../lib/momentExamples");

const SECS_CHOICES = [3, 5, 10, 15, 20, 30, 45, 60];
const CAP_MAX = 200, CAP_MIN = 2;
const TRIGGERS_MAX = 20;
const GRACE_MS = 1500;           // скільки ще приймаємо фото після кінця таймера (затримка мережі)
const SHOTS_MAX = 1500;          // фото в одній кімнаті
const PHOTO_TTL_MS = 24 * 3600 * 1000;
const PHOTO_MAX_B64 = 26000;     // ~19 КБ: клієнт стискає до 240×300 JPEG
const photos = new Map();        // "кімната/id" -> { buf, at }
const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of photos) if (now - v.at > PHOTO_TTL_MS) photos.delete(k); }, 10 * 60 * 1000);
sweep.unref();

const DEFAULT_TRIGGERS = [
  { emoji: "🍷", word: "вино", task: "селфі з келихом" },
  { emoji: "🙌", word: "руки вгору", task: "селфі з піднятими руками" },
  { emoji: "🎧", word: "діджей", task: "селфі в образі діджея" },
  { emoji: "💍", word: "наречений / наречена", task: "селфі з молодятами або з обручкою" },
  { emoji: "🍾", word: "шампанське", task: "селфі з пляшкою чи келихом шампанського" },
  { emoji: "💃", word: "танці", task: "селфі в танцювальній позі" },
  { emoji: "😘", word: "кохання", task: "селфі з повітряним поцілунком" },
  { emoji: "🎂", word: "торт", task: "селфі з тортом або зі свічкою" },
];

const clean = (s, max) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

function cleanSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  // song: слово ховаємо, гості вгадують його з пісні; emoji/text: завдання показуємо відкрито на екрані й у телефоні.
  // photo: гості повторюють фото-приклад ведучого (./repeat.js).
  const mode = ["emoji", "text", "photo"].includes(s.mode) ? s.mode : "song";
  let triggers = Array.isArray(s.triggers) ? s.triggers : DEFAULT_TRIGGERS;
  triggers = triggers.slice(0, TRIGGERS_MAX).map((t) => {
    const o = t && typeof t === "object" ? t : {};
    return { emoji: clean(o.emoji, 4) || "📸", word: clean(o.word, 30), task: clean(o.task, 60) };
  // у режимі «смайлик» сам смайлик і є завданням — слово/текст там не заповнюються, тому не відкидаємо такі рядки.
  }).filter((t) => t.word || t.task || mode === "emoji");
  const cap = Math.round(Number(s.maxPlayers));
  return {
    secs: SECS_CHOICES.includes(Number(s.secs)) ? Number(s.secs) : 30,
    maxPlayers: cap >= CAP_MIN && cap <= CAP_MAX ? cap : 100,      // скільки гостей можуть зайти в кімнату
    elim: s.elim === "last" ? "last" : "none",                       // last: вибуває останній або хто не встиг; none: усі грають до кінця
    mode,
    triggers,
    // Лише для режиму «photo»: назва на екрані, час на раунд (0 — без таймера), перевірка фото перед показом.
    title: clean(s.title, repeat.TITLE_MAX),
    photoSecs: repeat.PHOTO_SECS.includes(Number(s.photoSecs)) ? Number(s.photoSecs) : 0,
    check: s.check === true,
  };
}

function savePhoto(r, dataUrl) {
  if (r.shots.length >= SHOTS_MAX) return null;
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m || m[1].length > PHOTO_MAX_B64) return null;
  const buf = Buffer.from(m[1], "base64");
  if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;   // справжній JPEG
  const id = crypto.randomBytes(6).toString("hex");
  photos.set(r.id + "/" + id, { buf, at: Date.now() });
  return id;
}
function getPhoto(room, id) {
  const v = photos.get(String(room) + "/" + String(id));
  return v && Date.now() - v.at <= PHOTO_TTL_MS ? v.buf : repeat.getPhoto(room, id);
}
function dropPhotos(r) { for (const s of r.shots) photos.delete(r.id + "/" + s.id); r.shots.length = 0; }

const players = (r) => [...r.players.values()];
const alive = (r) => players(r).filter((p) => p.alive);
const roundShots = (r) => r.shots.filter((s) => s.round === r.round && alive(r).some((p) => p.id === s.pid)).sort((a, b) => a.order - b.order);

const isFree = (r) => (r.phase === "final" && r.free != null ? r.free : r.settings.elim !== "last");   // ніхто не вибуває
// Хто грає цей раунд: без вибування гість міг просто піти з вечора, тож на відключених не чекаємо.
const inRound = (r) => (isFree(r) ? alive(r).filter((p) => p.ws || (p.shot && p.shot.round === r.round)) : alive(r));

function endShoot(r) {
  if (!isFree(r)) return startJudge(r);
  r.out = new Set(); r.lastOut = [];
  toWait(r);
}
// Завдання йдуть по черзі, після останнього знову перше; listDone підказує ведучому, що список зіграно.
function toWait(r) {
  const n = r.settings.triggers.length;
  r.played = trigView(r); r.listDone = r.trig != null && r.trig === n - 1;
  r.phase = "wait"; r.trig = r.trig == null ? first(r) : (r.trig + 1) % n;
}
function startJudge(r) {
  r.phase = "judge";
  const have = new Set(roundShots(r).map((s) => s.pid));
  r.out = new Set(alive(r).filter((p) => !have.has(p.id)).map((p) => p.id));   // хто не встиг — вибуває, але ведучий може помилувати
  // Режим «останній вибуває»: якщо встигли всі, вибуває той, хто надіслав фото останнім (ведучий може змінити).
  const rs = roundShots(r);
  if (r.out.size === 0 && rs.length > 1) r.out.add(rs[rs.length - 1].pid);
}
function finish(r) {
  r.free = isFree(r); r.phase = "final"; r.fav = null;
}
function confirm(r) {
  const out = alive(r).filter((p) => r.out.has(p.id));
  const stay = alive(r).length - out.length;
  const drop = stay >= 1 ? out : [];      // не можна вилучити всіх: тоді раунд просто не зараховується
  for (const p of alive(r)) p.result = drop.includes(p) ? "out" : "pass";
  for (const p of drop) p.alive = false;
  r.lastOut = drop.map((p) => p.name);
  if (alive(r).length <= 1) return finish(r);
  toWait(r);
}
const first = (r) => (r.settings.triggers.length ? 0 : null);
function newRound(r, i) {
  if (!isFree(r) && alive(r).length < 2) return finish(r);
  r.round += 1; r.endAt = 0; r.out = new Set(); r.lastOut = []; r.listDone = false;
  if (Number.isInteger(i) && r.settings.triggers[i]) r.trig = i;   // інакше те, що далі за чергою
  if (r.trig == null) r.trig = first(r);
  for (const p of players(r)) p.result = "";
  // Завдання видно одразу, тож знімаємо відразу. Лише з піснею ведучий чекає на слово й дає сигнал сам.
  if (r.settings.mode === "song") r.phase = "listen"; else shoot(r);
}
function shoot(r) { r.phase = "shoot"; r.endAt = Date.now() + r.settings.secs * 1000; }

function restart(r) {
  dropPhotos(r);
  r.phase = "lobby"; r.round = 0; r.seq = 0; r.trig = first(r); r.fav = null; r.out = new Set(); r.lastOut = []; r.free = null; r.played = null; r.listDone = false;
  for (const p of players(r)) { p.alive = true; p.shot = null; p.result = ""; }
}

const shotView = (r, s) => { const p = r.players.get(s.pid); return { id: s.id, pid: s.pid, name: p ? p.name : "", round: s.round, n: s.order }; };
const isPhoto = (r) => r.settings.mode === "photo";
const trigView = (r) => (r.trig != null && r.settings.triggers[r.trig]) || null;

module.exports = {
  id: "catch-moment",
  maxPlayers: 200,
  maxPayload: repeat.PHOTO_MAX_B64 + 4000,   // фото приходить у повідомленні: селфі ~10–19 КБ, у «Повтори фото» до ~150 КБ
  nameMax: 24,
  cleanSettings,
  getPhoto,
  DEFAULT_TRIGGERS,

  prepare: async (m, userId, services) => {
    const loadExamples = async () => (services && services.prisma ? listExamples(services.prisma, userId) : []);
    return { settings: cleanSettings(m.settings), examples: await loadExamples().catch(() => []), loadExamples }; // без прикладів звичайна гра має йти далі
  },
  // У демо без акаунта своїх прикладів немає, тож лишається звичайна гра.
  prepareDemo: (m) => { const settings = cleanSettings(m.settings); if (settings.mode === "photo") settings.mode = "song"; return { settings }; },
  // Що телефон може дізнатися до входу: від режиму залежить, що просити на першому екрані.
  publicInfo: (r) => ({ mode: r.settings.mode, title: r.settings.title }),
  hasExample: (r, id) => r.rp.list.includes(id),
  createState: (extra) => { const settings = (extra && extra.settings) || cleanSettings(); return { settings, cap: settings.maxPlayers, phase: "lobby", round: 0, endAt: 0, trig: settings.triggers.length ? 0 : null, out: new Set(), lastOut: [], free: null, played: null, listDone: false, shots: [], seq: 0, fav: null, rp: repeat.createState(extra) }; },
  createPlayer: (r) => ({ alive: r.phase === "lobby" || (r.phase !== "final" && isFree(r)), shot: null, result: "", note: "", noteUntil: 0 }),
  stage: (r) => (r.phase === "lobby" ? "wait" : r.phase === "final" ? "end" : "play"),
  guestOver: (r, p) => !isPhoto(r) && !p.alive,   // вибув: далі лише дивиться
  joinedInfo: (r) => ({ phase: r.phase }),

  onPlayerMessage(r, p, m) {
    if (isPhoto(r)) return repeat.onPlayerMessage(r, p, m);
    if (m.t !== "shot") return;
    const now = Date.now();
    const note = (s) => { p.note = s; p.noteUntil = now + 4000; };
    if (r.phase !== "shoot" || now > r.endAt + GRACE_MS) return note("Час вийшов.");
    if (!p.alive) return;
    if (p.shot && p.shot.round === r.round) return;          // одне фото за раунд
    const id = savePhoto(r, m.photo);
    if (!id) return note("Не вдалося надіслати фото. Спробуй ще раз.");
    const s = { id, pid: p.id, round: r.round, order: ++r.seq, at: now };
    r.shots.push(s); p.shot = s;
  },

  onHostMessage(r, m) {
    const t = m.t;
    if (t === "settings") {
      const was = r.settings;
      r.settings = cleanSettings(Object.assign({}, was, m.settings));
      // «Повтори фото» — окрема гра: перейти до неї чи з неї можна лише до початку або після фіналу.
      if ((was.mode === "photo") !== isPhoto(r)) {
        if (r.guest || (r.phase !== "lobby" && r.phase !== "final")) r.settings.mode = was.mode;
        else if (r.phase === "final") { repeat.reset(r); restart(r); }
      }
      r.cap = r.settings.maxPlayers;
      if (r.trig == null || !r.settings.triggers[r.trig] || was.mode !== r.settings.mode) r.trig = first(r);
      if (r.phase === "listen" && r.settings.mode !== "song") shoot(r);   // без пісні чекати на слово немає чого
      // Перемкнули на «ніхто не вибуває» посеред гри: усі повертаються.
      if (was.elim !== r.settings.elim && isFree(r) && r.phase !== "final") {
        for (const p of players(r)) p.alive = true;
        if (r.phase === "judge") endShoot(r);
      }
      return;
    }
    if (isPhoto(r)) { repeat.onHostMessage(r, m); for (const p of players(r)) p.alive = true; return; }
    if (t === "trig") { if (r.phase === "listen" || r.phase === "shoot" || r.phase === "wait" || r.phase === "lobby") { if (Number.isInteger(m.i) && r.settings.triggers[m.i]) r.trig = m.i; } return; }
    if (t === "newround" && (r.phase === "lobby" || r.phase === "wait")) return newRound(r, m.i);
    if (t === "go" && r.phase === "listen") return shoot(r);
    if (t === "endshoot" && r.phase === "shoot") return endShoot(r);
    if (t === "toggle" && r.phase === "judge" && typeof m.pid === "string") {
      const p = r.players.get(m.pid);
      if (p && p.alive) { if (r.out.has(m.pid)) r.out.delete(m.pid); else r.out.add(m.pid); }
      return;
    }
    if (t === "confirm" && r.phase === "judge") return confirm(r);
    if (t === "finish" && r.phase !== "final" && r.phase !== "lobby") return finish(r);
    if (t === "fav" && r.phase === "final") { r.fav = typeof m.id === "string" && r.shots.some((s) => s.id === m.id) ? m.id : null; return; }
    if (t === "restart" && r.phase === "final") return restart(r);
    if (t === "kick" && typeof m.pid === "string" && r.phase === "lobby") r.players.delete(m.pid);
  },

  tick(r, now) {
    if (isPhoto(r)) { repeat.tick(r, now); return false; }
    if (r.phase === "shoot") {
      const a = inRound(r);
      const got = a.filter((p) => p.shot && p.shot.round === r.round).length;
      if (now >= r.endAt || (a.length && got >= a.length)) endShoot(r);
    }
    return false;
  },

  hostState(r, now) {
    if (isPhoto(r)) return repeat.hostState(r, now);
    const a = alive(r), all = players(r);
    const st = {
      phase: r.phase, round: r.round, room: r.id, settings: r.settings, trig: r.trig, trigInfo: trigView(r),
      left: r.phase === "shoot" ? Math.max(0, Math.ceil((r.endAt - now) / 1000)) : 0, secs: r.settings.secs,
      count: all.filter((p) => p.ws).length, registered: all.length,
      alive: a.map((p) => ({ id: p.id, name: p.name, hue: p.hue, on: Boolean(p.ws) })),
      lastOut: r.lastOut, free: isFree(r),
    };
    if (r.phase === "wait") { st.listDone = Boolean(r.listDone); if (st.free) { st.played = r.played || null; st.shots = roundShots(r).map((s) => shotView(r, s)); } }
    if (r.phase === "lobby") st.lobby = all.map((p) => ({ id: p.id, name: p.name, hue: p.hue, on: Boolean(p.ws) }));
    if (r.phase === "shoot") {
      const rs = roundShots(r);
      st.slots = inRound(r).map((_, i) => (rs[i] ? shotView(r, rs[i]) : null));
      st.waiting = inRound(r).filter((p) => !(p.shot && p.shot.round === r.round)).map((p) => p.name);
    }
    if (r.phase === "judge") {
      const rs = roundShots(r), by = new Map(rs.map((s) => [s.pid, s]));
      st.judge = [...rs.map((s) => s.pid), ...a.filter((p) => !by.has(p.id)).map((p) => p.id)].map((pid) => {
        const p = r.players.get(pid), s = by.get(pid);
        return { pid, name: p.name, shot: s ? shotView(r, s) : null, out: r.out.has(pid) };
      });
    }
    if (r.phase === "final") {
      const win = a.map((p) => { const mine = r.shots.filter((s) => s.pid === p.id); const last = mine[mine.length - 1]; return { id: p.id, name: p.name, shot: last ? shotView(r, last) : null }; });
      st.winners = st.free ? [] : win;
      st.gallery = r.shots.map((s) => shotView(r, s));
      st.fav = r.fav;
    }
    return st;
  },

  // Переїзд кімнати під час оновлення сайту (../handoff.js).
  pack(copy) {
    copy.rp = { ...copy.rp, load: null };
    return [...[...photos].filter(([k]) => k.startsWith(copy.id + "/")).map(([k, v]) => ["s", k, v.buf]), ...repeat.packPhotos(copy.id).map(([k, buf]) => ["r", k, buf])];
  },
  async unpack(r, list, services) {
    for (const [kind, k, buf] of list) if (kind === "r") repeat.addPhoto(k, buf); else photos.set(k, { buf, at: Date.now() });
    if (services && services.prisma && r.hostUserId) r.rp.load = () => listExamples(services.prisma, r.hostUserId);
  },

  playerState(r, p, now) {
    if (isPhoto(r)) return repeat.playerState(r, p, now);
    const mine = p.shot && p.shot.round === r.round ? p.shot : null;
    const fav = r.phase === "final" && r.fav ? r.shots.find((s) => s.id === r.fav) : null;
    return {
      phase: r.phase, round: r.round, alive: p.alive, secs: r.settings.secs,
      left: r.phase === "shoot" ? Math.max(0, Math.ceil((r.endAt - now) / 1000)) : 0,
      sent: Boolean(mine), result: p.result,
      free: isFree(r), winner: r.phase === "final" && !isFree(r) && p.alive,
      fav: Boolean(fav && fav.pid === p.id),
      left_players: alive(r).length,
      note: now < p.noteUntil ? p.note : "",
      // У режимі «пісня» слово — секрет (гості вгадують його самі); в «смайлик»/«текст» показуємо завдання відкрито.
      mode: r.settings.mode,
      trigInfo: r.settings.mode !== "song" && ["listen", "shoot", "judge"].includes(r.phase) ? trigView(r) : null,
    };
  },
};
