// «Ялинка гостей»: гості сканують QR-код, знімають селфі, і воно «зависає» круглою прикрасою на великій новорічній ялинці.
// Ведучий обирає тему (вітальня, зимова ніч, золота зала), за потреби перевіряє фото перед показом (модерація),
// а наприкінці зберігає ялинку картинкою. Усе спільне (кімнати, доступ, демо, вебсокет) робить ../engine.js.
// Фото живуть лише в пам'яті сервера (не в базі й не на диску) і видаляються через добу.
// Пульт модератора — це гравець із правильним ключем rk (див. onJoin): він бачить чергу й може схвалювати (як у «Стіні вітань»).
const crypto = require("crypto");

const THEMES = ["room", "forest", "hall"];
const ORN_MIN = 6, ORN_MAX = 100;            // скільки прикрас вміщає ялинка
const COOLDOWN_MS = 4000;                    // пауза між надсиланнями фото одним гостем
const PENDING_MAX = 60;                      // скільки фото може чекати на перевірку
const PHOTO_TTL_MS = 24 * 3600 * 1000;
const PHOTO_MAX_B64 = 20000;                 // ~15 КБ: клієнт стискає до 200×200 JPEG (прикраса, черга, картинка ялинки)
const BIG_MAX_B64 = 160000;                  // ~120 КБ: те саме фото до 720×720 для великої появи на екрані
const BIG_TOTAL = 48 * 1024 * 1024;          // скільки пам'яті можуть зайняти великі фото всіх кімнат разом
const photos = new Map();                    // "кімната/id" -> { buf, at }
const bigs = new Map();                      // "кімната/id" -> великий JPEG, найстаріші спереду
let bigBytes = 0;
function dropKey(k) { photos.delete(k); const b = bigs.get(k); if (b) { bigBytes -= b.length; bigs.delete(k); } }
const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of photos) if (now - v.at > PHOTO_TTL_MS) dropKey(k); }, 10 * 60 * 1000);
sweep.unref();

function cleanSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const n = Math.round(Number(s.maxOrn));
  return {
    theme: THEMES.includes(s.theme) ? s.theme : "room",
    moderation: s.moderation !== false,                          // за замовчуванням спершу перевірка
    maxOrn: n >= ORN_MIN && n <= ORN_MAX ? n : ORN_MAX,          // скільки гостей може висіти на ялинці
    names: s.names === true,                                     // підписи з іменами під прикрасами
  };
}

function readJpeg(dataUrl, max) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m || m[1].length > max) return null;
  const buf = Buffer.from(m[1], "base64");
  return buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff ? null : buf;   // справжній JPEG
}
function savePhoto(r, dataUrl, bigUrl) {
  const buf = readJpeg(dataUrl, PHOTO_MAX_B64);
  if (!buf) return null;
  const id = crypto.randomBytes(6).toString("hex"), key = r.id + "/" + id;
  photos.set(key, { buf, at: Date.now() });
  addBig(key, bigUrl ? readJpeg(bigUrl, BIG_MAX_B64) : null);
  return id;
}
function addBig(key, big) {
  if (!big) return;
  bigs.set(key, big); bigBytes += big.length;
  // Пам'ять скінчилась: найстаріші великі фото вже показано, для них лишається мале.
  for (const [k, b] of bigs) { if (bigBytes <= BIG_TOTAL) break; bigs.delete(k); bigBytes -= b.length; }
}
// big: велике фото, а якщо його немає (стара сторінка гостя або забракло пам'яті), то мале.
function getPhoto(room, id, big) {
  const key = String(room) + "/" + String(id), v = photos.get(key);
  if (!v || Date.now() - v.at > PHOTO_TTL_MS) return null;
  return (big && bigs.get(key)) || v.buf;
}
const dropPhoto = (r, id) => { if (id) dropKey(r.id + "/" + id); };

const hung = (r) => r.orns.filter((o) => o.status === "hung");
const pending = (r) => r.orns.filter((o) => o.status === "pending");
const mineActive = (r, pid) => r.orns.filter((o) => o.pid === pid && (o.status === "hung" || o.status === "pending"));
const freeSlot = (r) => {
  const used = new Set(hung(r).map((o) => o.slot));
  for (let i = 0; i < r.settings.maxOrn; i++) if (!used.has(i)) return i;
  return -1;
};
const freeCount = (r) => Math.max(0, r.settings.maxOrn - hung(r).length);

// Прибирає прикрасу: фото стирається одразу.
function gone(r, o) { dropPhoto(r, o.photo); o.photo = null; o.status = "gone"; o.slot = -1; }
// Вішає прикрасу на ялинку; якщо в гостя вже була інша — нова займає її місце. Повертає false, якщо ялинка заповнена.
function hang(r, o) {
  const old = hung(r).find((x) => x.pid === o.pid && x !== o);
  let slot = old ? old.slot : freeSlot(r);
  if (slot < 0) return false;
  if (old) gone(r, old);
  o.status = "hung"; o.slot = slot; o.hungAt = Date.now(); r.lastHung = o.id;
  return true;
}
// Після зменшення ліміту прикраси зі слотів за межею переїжджають на вільні місця (ліміт ніколи не менший за кількість прикрас).
function fit(r) {
  r.settings.maxOrn = Math.max(r.settings.maxOrn, hung(r).length, ORN_MIN);
  for (const o of hung(r)) if (o.slot >= r.settings.maxOrn) o.slot = freeSlot(r);
  r.cap = r.settings.maxOrn + 4;       // з запасом на пульт модератора й гостей, що ще не зняли фото
}
function trim(r) { while (r.orns.length > 400) { const i = r.orns.findIndex((o) => o.status === "gone"); if (i < 0) break; r.orns.splice(i, 1); } }

// Команди модерації: однакові для ведучого й для пульта.
function moderate(r, m) {
  const o = typeof m.id === "string" ? r.orns.find((x) => x.id === m.id) : null;
  if (m.t === "approve" && o && o.status === "pending") hang(r, o);
  else if (m.t === "reject" && o && o.status === "pending") gone(r, o);
  else if (m.t === "remove" && o && o.status === "hung") gone(r, o);
  else if (m.t === "approveall") for (const x of pending(r)) { if (!hang(r, x)) break; }
  else if (m.t === "theme" && THEMES.includes(m.theme)) r.settings.theme = m.theme;
  trim(r);
}

const view = (o) => ({ id: o.id, name: o.name, photo: o.photo, slot: o.slot, at: o.at });

module.exports = {
  id: "photo-tree",
  maxPlayers: ORN_MAX + 4,
  maxPayload: PHOTO_MAX_B64 + BIG_MAX_B64 + 6000,   // мале й велике фото приходять одним повідомленням (~60–130 КБ)
  cleanSettings,
  getPhoto,

  prepare: async (m) => ({ settings: cleanSettings(m.settings) }),
  createState: (extra) => {
    const settings = (extra && extra.settings) || cleanSettings();
    return { settings, cap: settings.maxOrn + 4, orns: [], lastHung: null, rk: crypto.randomBytes(6).toString("hex") };
  },
  createPlayer: () => ({ mod: false, nextAt: 0, note: "", noteUntil: 0 }),
  onJoin(r, p, m) { p.mod = Boolean(m && typeof m.rk === "string" && m.rk === r.rk); },
  joinedInfo: (r) => ({ theme: r.settings.theme }),

  onPlayerMessage(r, p, m) {
    const now = Date.now();
    if (p.mod) { if (["approve", "reject", "remove", "approveall", "theme"].includes(m.t)) moderate(r, m); return; }
    const note = (s) => { p.note = s; p.noteUntil = now + 4000; };
    if (m.t === "unhang") {                           // гість сам знімає свою прикрасу (фото стирається)
      for (const o of mineActive(r, p.id)) gone(r, o);
      return;
    }
    if (m.t !== "photo") return;
    if (now < p.nextAt) return note("Зачекай кілька секунд перед наступним фото.");
    const own = mineActive(r, p.id);
    const wait = own.find((o) => o.status === "pending");
    if (!wait && !own.length && freeCount(r) === 0) return note("Ялинка вже заповнена. Дякуємо, що були з нами!");
    if (!wait && r.settings.moderation && pending(r).length >= PENDING_MAX) return note("Черга переповнена, спробуй за хвилину.");
    const id = savePhoto(r, m.photo, m.big);
    if (!id) return note("Не вдалося надіслати фото. Спробуй ще раз.");
    p.nextAt = now + COOLDOWN_MS;
    let o = wait;
    if (o) { dropPhoto(r, o.photo); o.photo = id; o.at = now; }                       // нове фото замінює те, що ще чекає
    else { o = { id: crypto.randomBytes(4).toString("hex"), pid: p.id, name: p.name, photo: id, slot: -1, status: "pending", at: now, hungAt: 0 }; r.orns.push(o); }
    o.name = p.name;
    if (!r.settings.moderation && !hang(r, o)) { gone(r, o); note("Ялинка вже заповнена."); }
    trim(r);
  },

  onHostMessage(r, m) {
    if (m.t === "settings") { r.settings = cleanSettings(Object.assign({}, r.settings, m.settings)); fit(r); return; }
    if (m.t === "clear") { for (const o of r.orns) if (o.status === "hung" || o.status === "pending") gone(r, o); r.lastHung = null; return; }
    moderate(r, m);
  },

  tick() { return false; },

  hostState(r) {
    const h = hung(r), pend = pending(r);
    return {
      room: r.id, rk: r.rk, settings: r.settings,
      guests: [...r.players.values()].filter((p) => !p.mod && p.ws).length,
      free: freeCount(r), last: r.lastHung,
      orns: h.map(view),
      pending: pend.map(view),
    };
  },

  // Переїзд кімнати під час оновлення сайту (../handoff.js).
  pack: (copy) => [...photos].filter(([k]) => k.startsWith(copy.id + "/")).map(([k, v]) => [k, v.buf, bigs.get(k) || null]),
  unpack(r, list) { for (const [k, buf, big] of list) { dropKey(k); photos.set(k, { buf, at: Date.now() }); addBig(k, big); } },

  playerState(r, p) {
    if (p.mod) {
      const s = this.hostState(r);
      return { mod: true, room: s.room, settings: s.settings, guests: s.guests, free: s.free, orns: s.orns.length, pending: s.pending };
    }
    const mine = mineActive(r, p.id);
    const h = mine.find((o) => o.status === "hung"), w = mine.find((o) => o.status === "pending");
    const now = Date.now();
    return {
      theme: r.settings.theme, moderation: r.settings.moderation,
      status: w ? "pending" : h ? "hung" : "none",                     // pending: фото чекає на перевірку (навіть якщо стара вже висить)
      photo: (w || h) ? (w || h).photo : null,
      hungPhoto: h ? h.photo : null,
      full: freeCount(r) === 0,
      total: hung(r).length, max: r.settings.maxOrn,
      wait: Math.max(0, Math.ceil((p.nextAt - now) / 1000)),
      note: now < p.noteUntil ? p.note : "",
    };
  },
};
