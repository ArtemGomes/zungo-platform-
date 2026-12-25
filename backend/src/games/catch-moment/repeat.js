// «Лови мить», режим «Повтори фото»: ведучий показує своє фото-приклад, гості повторюють його й надсилають знімок.
// Приклад один на всіх. Ніхто не вибуває, зайти можна будь-коли, підпис гість пише один раз на вході.
// Фази: lobby → round (знімаємо) → pick (ведучий обирає найкраще) → round … → final (галерея).
// Приклади лежать у базі (акаунт ведучого), фото гостей — лише в пам'яті сервера, до доби.
const crypto = require("crypto");

const PHOTO_SECS = [0, 30, 60, 90, 120, 180];  // 0 — без таймера
const TITLE_MAX = 40;
const PHOTO_MAX_B64 = 200000;                   // ~150 КБ: телефон стискає до 1200 px
const GRACE_MS = 8000;                          // фото важче за селфі, тож мережі даємо більше часу після «стоп»
const SHOTS_MAX = 600;                          // фото в одній кімнаті
const TOTAL_MAX = 96 * 1024 * 1024;             // скільки пам'яті можуть зайняти фото всіх кімнат разом
const PHOTO_TTL_MS = 24 * 3600 * 1000;
const COOLDOWN_MS = 1500;

const photos = new Map();                       // "кімната/id" -> { buf, at }, найстаріші спереду
let total = 0;
function drop(k) { const v = photos.get(k); if (v) { total -= v.buf.length; photos.delete(k); } }
const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of photos) if (now - v.at > PHOTO_TTL_MS) drop(k); }, 10 * 60 * 1000);
sweep.unref();

function readJpeg(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m || m[1].length > PHOTO_MAX_B64) return null;
  const buf = Buffer.from(m[1], "base64");
  return buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff ? null : buf;
}
function addPhoto(k, buf) {
  drop(k); photos.set(k, { buf, at: Date.now() }); total += buf.length;
  for (const old of photos.keys()) { if (total <= TOTAL_MAX) break; drop(old); }
}
const packPhotos = (room) => [...photos].filter(([k]) => k.startsWith(room + "/")).map(([k, v]) => [k, v.buf]);
function getPhoto(room, id) {
  const v = photos.get(String(room) + "/" + String(id));
  return v && Date.now() - v.at <= PHOTO_TTL_MS ? v.buf : null;
}

const createState = (extra) => ({ list: (extra && extra.examples) || [], load: (extra && extra.loadExamples) || null, cur: null, opened: [], endAt: 0, closedAt: 0, shots: [], best: {}, seq: 0 });

const remove = (r, s) => {
  drop(r.id + "/" + s.id);
  r.rp.shots = r.rp.shots.filter((x) => x !== s);
  if (r.rp.best[s.ex] === s.id) delete r.rp.best[s.ex];
};
const find = (r, id) => r.rp.shots.find((s) => s.id === id);
const mineOf = (r, p) => r.rp.shots.find((s) => s.pid === p.id && s.ex === r.rp.cur);
const nextOf = (r) => { const { list, opened, cur } = r.rp, i = list.indexOf(cur); return list.slice(i + 1).concat(list.slice(0, i + 1)).find((id) => !opened.includes(id)) || null; };

function reset(r) {
  for (const s of r.rp.shots) drop(r.id + "/" + s.id);
  Object.assign(r.rp, { cur: null, opened: [], shots: [], best: {}, seq: 0, endAt: 0, closedAt: 0 });
  r.phase = "lobby";
}
function open(r, id, now) {
  r.rp.cur = id; r.phase = "round"; r.rp.closedAt = 0;
  r.rp.endAt = r.settings.photoSecs ? now + r.settings.photoSecs * 1000 : 0;
  if (!r.rp.opened.includes(id)) r.rp.opened.push(id);
}
function close(r, now) { r.phase = "pick"; r.rp.endAt = 0; r.rp.closedAt = now; }

// Ведучий додав, прибрав або переставив приклади, поки гра відкрита.
function setList(r, ids) {
  const rp = r.rp; rp.list = ids; rp.opened = rp.opened.filter((id) => ids.includes(id));
  for (const s of rp.shots.filter((x) => !ids.includes(x.ex))) remove(r, s);
  if (rp.cur && !ids.includes(rp.cur)) { rp.cur = null; if (r.phase !== "final") r.phase = rp.opened.length ? "pick" : "lobby"; }
}

function onPlayerMessage(r, p, m) {
  if (m.t !== "shot") return;
  const now = Date.now(), rp = r.rp;
  const note = (s) => { p.note = s; p.noteUntil = now + 5000; };
  const isOpen = r.phase === "round" || (r.phase === "pick" && now - rp.closedAt <= GRACE_MS);
  if (!isOpen || m.ex !== rp.cur) return note("Цей раунд уже закінчився. Чекай на наступне фото.");
  if (now - (p.shotAt || 0) < COOLDOWN_MS) return;
  const old = mineOf(r, p);
  if (!old && rp.shots.length >= SHOTS_MAX) return note("Забагато фото. Скажи про це ведучому.");
  const buf = readJpeg(m.photo);
  if (!buf) return note("Не вдалося надіслати фото. Спробуй ще раз.");
  p.shotAt = now;
  if (old) remove(r, old);                      // гість перезняв: лишається останнє фото
  const id = crypto.randomBytes(6).toString("hex");
  addPhoto(r.id + "/" + id, buf);
  rp.shots.push({ id, pid: p.id, name: p.name, ex: rp.cur, n: ++rp.seq, status: r.settings.check ? "pending" : "shown" });
}

function onHostMessage(r, m) {
  const now = Date.now(), rp = r.rp, t = m.t;
  if (t === "examples") { if (rp.load) Promise.resolve(rp.load()).then((ids) => setList(r, ids)).catch(() => {}); return; }
  if (t === "show") {                            // відкрити приклад: названий або наступний за чергою
    const id = typeof m.ex === "string" ? rp.list.find((x) => x === m.ex) : nextOf(r);
    if (id && r.phase !== "final") open(r, id, now);
    return;
  }
  if (t === "stop" && r.phase === "round") return close(r, now);
  if (t === "more" && r.phase === "pick" && rp.cur) return open(r, rp.cur, now);
  if (t === "finish" && (r.phase === "round" || r.phase === "pick")) { r.phase = "final"; rp.endAt = 0; return; }
  if (t === "restart" && r.phase === "final") return reset(r);
  if (t === "best") { const s = find(r, m.id); if (s && s.status === "shown") { if (rp.best[s.ex] === s.id) delete rp.best[s.ex]; else rp.best[s.ex] = s.id; } return; }
  if (t === "approve") { const s = find(r, m.id); if (s && s.status === "pending") { s.status = "shown"; s.n = ++rp.seq; } return; }
  if (t === "approveall") { for (const s of rp.shots) if (s.status === "pending") { s.status = "shown"; s.n = ++rp.seq; } return; }
  if (t === "remove") {
    const s = find(r, m.id); if (!s) return;
    const p = r.players.get(s.pid); remove(r, s);
    if (p) { p.note = "Ведучий не показав це фото. Спробуй зняти інше."; p.noteUntil = now + 8000; }
    return;
  }
  if (t === "kick" && typeof m.pid === "string") { for (const s of rp.shots.filter((x) => x.pid === m.pid)) remove(r, s); r.players.delete(m.pid); }
}

function tick(r, now) { if (r.phase === "round" && r.rp.endAt && now >= r.rp.endAt) close(r, now); }

const left = (r, now) => (r.phase === "round" && r.rp.endAt ? Math.max(0, Math.ceil((r.rp.endAt - now) / 1000)) : null);
const view = (s) => ({ id: s.id, pid: s.pid, name: s.name, ex: s.ex, n: s.n });
const shown = (r, ex) => r.rp.shots.filter((s) => s.status === "shown" && s.ex === ex).sort((a, b) => a.n - b.n).map(view);

function hostState(r, now) {
  const rp = r.rp, all = [...r.players.values()];
  return {
    mode: "photo", phase: r.phase, room: r.id, settings: r.settings, title: r.settings.title,
    list: rp.list, opened: rp.opened, cur: rp.cur, next: nextOf(r), left: left(r, now),
    guests: all.map((p) => ({ id: p.id, name: p.name, hue: p.hue, on: Boolean(p.ws) })), count: all.filter((p) => p.ws).length,
    shots: rp.cur ? shown(r, rp.cur) : [],
    pending: rp.shots.filter((s) => s.status === "pending").map(view),
    best: rp.best,
    gallery: r.phase === "final" ? rp.opened.map((ex) => ({ ex, shots: shown(r, ex) })).filter((g) => g.shots.length) : null,
  };
}
function playerState(r, p, now) {
  const rp = r.rp, mine = rp.cur ? mineOf(r, p) : null, wins = Object.values(rp.best);
  return {
    mode: "photo", phase: r.phase, room: r.id, title: r.settings.title,
    ex: r.phase === "round" || r.phase === "pick" ? rp.cur : null, left: left(r, now),
    mine: mine ? mine.id : null, wait: Boolean(mine && mine.status === "pending"),
    best: r.phase === "final" ? rp.shots.some((s) => s.pid === p.id && wins.includes(s.id)) : Boolean(mine && rp.best[mine.ex] === mine.id),
    note: now < p.noteUntil ? p.note : "",
  };
}

module.exports = { PHOTO_SECS, TITLE_MAX, PHOTO_MAX_B64, createState, reset, getPhoto, addPhoto, packPhotos, onPlayerMessage, onHostMessage, tick, hostState, playerState };
