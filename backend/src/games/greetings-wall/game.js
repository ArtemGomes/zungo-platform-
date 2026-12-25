// «Стіна вітань»: гості надсилають привітання з телефонів, ведучий (або діджей з пульта) схвалює їх,
// і вони з'являються на великому екрані. Усе спільне (кімнати, доступ, демо, вебсокет) робить ../engine.js.
// Пульт модератора — це гравець із правильним ключем rk (див. onJoin): він бачить чергу й може схвалювати.
const crypto = require("crypto");

const TEXT_MAX = 100;       // символів у привітанні
const NAME_MAX = 20;        // символів в імені під привітанням
const COOLDOWN_MS = 7000;   // пауза між привітаннями одного гостя
const PENDING_MAX = 60;     // скільки привітань може чекати на перевірку
const HISTORY_MAX = 300;    // скільки привітань пам'ятаємо в кімнаті
const GAP_MS = 2500;        // пауза між появою схвалених привітань на екрані (черга)
const SCREEN_MAX = 30;      // скільки привітань тримаємо «на екрані» (старі йдуть угору за межі екрана)
const THEMES = ["classic", "newyear", "custom"];
const TTL_CHOICES = [0, 10, 20, 40, 90]; // 0 = без таймера: привітання йдуть угору, поки не зникнуть за краєм

// Аватарки: смайлик (випадковий, якщо гість не обрав) або мале стиснуте фото. Фото живуть лише в пам'яті сервера,
// не потрапляють у базу чи на диск і видаляються через добу (або раніше — коли кімната закривається/сервер перезапускається).
const EMOJIS = ["😀", "😎", "🥳", "😍", "🤩", "😇", "🤠", "🦊", "🐼", "🐯", "🦁", "🐸", "🐵", "🐧", "🦄", "🐶", "🐱", "🦉", "🐙", "🌟", "🎉", "🎈", "🍀", "🔥"];
const PHOTO_TTL_MS = 24 * 3600 * 1000;
const PHOTO_MAX_B64 = 16000;   // ~12 КБ: клієнт стискає до 96×96 JPEG
const photos = new Map();      // "кімната/id" -> { buf, at }
const sweep = setInterval(() => { const now = Date.now(); for (const [k, v] of photos) if (now - v.at > PHOTO_TTL_MS) photos.delete(k); }, 10 * 60 * 1000);
sweep.unref();
const rndEmoji = () => EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
function savePhoto(r, p, dataUrl) {
  // Стару фото прибираємо одразу, якщо жодне привітання на неї не посилається.
  if (p.photo) { if (!r.msgs.some((x) => x.photo === p.photo)) photos.delete(r.id + "/" + p.photo); p.photo = null; }
  if (dataUrl == null) return true;
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m || m[1].length > PHOTO_MAX_B64) return false;
  const buf = Buffer.from(m[1], "base64");
  if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return false;   // справжній JPEG
  p.photo = crypto.randomBytes(6).toString("hex");
  photos.set(r.id + "/" + p.photo, { buf, at: Date.now() });
  return true;
}
function getPhoto(room, id) {
  const v = photos.get(String(room) + "/" + String(id));
  return v && Date.now() - v.at <= PHOTO_TTL_MS ? v.buf : null;
}

const HEX = /^#[0-9a-f]{6}$/i;
const clean = (s, max) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

function cleanSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const c = s.custom && typeof s.custom === "object" ? s.custom : {};
  return {
    theme: THEMES.includes(s.theme) ? s.theme : "classic",
    moderation: s.moderation !== false,                        // за замовчуванням спершу перевірка
    ttl: TTL_CHOICES.includes(Number(s.ttl)) ? Number(s.ttl) : 0,
    custom: {
      bg: HEX.test(c.bg) ? c.bg : "#16161d",
      accent: HEX.test(c.accent) ? c.accent : "#ff6fb5",
      text: HEX.test(c.text) ? c.text : "#ffffff",
    },
  };
}

function find(r, id) { return r.msgs.find((x) => x.id === id); }
function onScreen(r) { return r.msgs.filter((x) => x.status === "shown"); }

// Показує привітання на екрані; найстаріші, що не влізли, зникають.
function show(r, msg, now) {
  msg.status = "shown"; msg.shownAt = now; msg.exp = r.settings.ttl ? now + r.settings.ttl * 1000 : Infinity;
  const live = onScreen(r);
  while (live.length > SCREEN_MAX) { const old = live.shift(); old.status = "done"; }
}
// Схвалені привітання стають у чергу й з'являються на екрані по одному.
function enqueue(r, msg) { msg.status = "queued"; flush(r, Date.now()); }
function flush(r, now) {
  const next = r.msgs.find((x) => x.status === "queued");
  if (next && now - (r.lastShow || 0) >= GAP_MS) { show(r, next, now); r.lastShow = now; }
}
function trim(r) {
  while (r.msgs.length > HISTORY_MAX) {
    const i = r.msgs.findIndex((x) => x.status !== "pending" && x.status !== "shown" && x.status !== "queued");
    if (i < 0) break;
    r.msgs.splice(i, 1);
  }
}
const pendingCount = (r) => r.msgs.filter((x) => x.status === "pending").length;

// Команди модерації: однакові для ведучого й для пульта.
function moderate(r, m, now) {
  const msg = typeof m.id === "string" ? find(r, m.id) : null;
  if (m.t === "approve" && msg && msg.status === "pending") {
    if (typeof m.text === "string") { const t = clean(m.text, TEXT_MAX); if (t) msg.text = t; }
    enqueue(r, msg);
  } else if (m.t === "reject" && msg && msg.status === "pending") {
    msg.status = "rejected";
  } else if (m.t === "remove" && msg && (msg.status === "shown" || msg.status === "queued")) {
    msg.status = "removed";
  } else if (m.t === "again" && msg && (msg.status === "done" || msg.status === "removed")) {
    enqueue(r, msg);
  } else if (m.t === "clearscreen") {
    for (const x of onScreen(r)) x.status = "removed";
  } else if (m.t === "settings") {
    const next = cleanSettings(Object.assign({}, r.settings, m.settings));
    // Якщо модерацію вимкнули, привітання з черги лишаються на розгляд ведучого.
    r.settings = next;
  }
  trim(r);
}

const view = (x, now) => ({ id: x.id, name: x.name, text: x.text, hue: x.hue, emoji: x.emoji, photo: x.photo && photos.has(x.room + "/" + x.photo) ? x.photo : null, status: x.status, at: x.at,
  left: x.status === "shown" && isFinite(x.exp) ? Math.max(0, Math.round((x.exp - now) / 1000)) : 0 });

module.exports = {
  id: "greetings-wall",
  maxPlayers: 500,
  maxPayload: 24000,          // фото-аватарка приходить у повідомленні (~8–12 КБ)
  cleanSettings,
  getPhoto,
  EMOJIS,

  prepare: async (m) => ({ settings: cleanSettings(m.settings) }),
  createState: (extra) => ({ settings: (extra && extra.settings) || cleanSettings(), msgs: [], rk: crypto.randomBytes(6).toString("hex") }),
  createPlayer: () => ({ emoji: rndEmoji(), photo: null, avatarAt: 0, mod: false, nextAt: 0, note: "", noteUntil: 0 }),
  onJoin(r, p, m) { p.mod = Boolean(m && typeof m.rk === "string" && m.rk === r.rk); },
  joinedInfo: (r) => ({ moderation: r.settings.moderation }),

  onPlayerMessage(r, p, m) {
    const now = Date.now();
    if (p.mod) {
      if (["approve", "reject", "remove", "again", "clearscreen", "settings"].includes(m.t)) moderate(r, m, now);
      return;
    }
    if (m.t === "avatar") {
      if (now - p.avatarAt < 1500) return;
      p.avatarAt = now;
      if (typeof m.emoji === "string" && EMOJIS.includes(m.emoji)) p.emoji = m.emoji;
      if (m.photo === null) savePhoto(r, p, null);
      else if (typeof m.photo === "string" && !savePhoto(r, p, m.photo)) { p.note = "Не вдалося завантажити фото. Спробуй інше."; p.noteUntil = now + 4000; }
      return;
    }
    if (m.t !== "greet") return;
    const text = clean(m.text, TEXT_MAX);
    const name = clean(m.name, NAME_MAX) || p.name || "Гість";
    const note = (s) => { p.note = s; p.noteUntil = now + 4000; };
    if (!text) return note("Напиши кілька слів.");
    if (now < p.nextAt) return note("Зачекай трохи перед наступним привітанням.");
    if (r.settings.moderation && pendingCount(r) >= PENDING_MAX) return note("Черга переповнена, спробуй за хвилину.");
    if (r.msgs.some((x) => x.pid === p.id && x.text === text && now - x.at < 60000)) return note("Це привітання вже надіслано.");
    p.nextAt = now + COOLDOWN_MS;
    const msg = { id: crypto.randomBytes(4).toString("hex"), pid: p.id, name, text, hue: p.hue, emoji: p.emoji, photo: p.photo, room: r.id, status: "pending", at: now, exp: 0, shownAt: 0 };
    r.msgs.push(msg);
    if (!r.settings.moderation) enqueue(r, msg);
    trim(r);
  },

  onHostMessage(r, m) {
    moderate(r, m, Date.now());
    if (m.t === "clearall") r.msgs.length = 0;
  },

  tick(r, now, dt, api, tick) {
    if (tick % 3 === 0) flush(r, now);
    if (tick % 15 !== 0) return false;
    for (const x of r.msgs) if (x.status === "shown" && now >= x.exp) x.status = "done";
    return false;
  },

  hostState(r, now) {
    const guests = [...r.players.values()].filter((p) => !p.mod && p.ws).length;
    return {
      settings: r.settings, rk: r.rk, room: r.id, guests,
      pending: r.msgs.filter((x) => x.status === "pending").map((x) => view(x, now)),
      shown: onScreen(r).map((x) => view(x, now)),
      queued: r.msgs.filter((x) => x.status === "queued").map((x) => view(x, now)),
      recent: r.msgs.filter((x) => x.status !== "pending" && x.status !== "shown" && x.status !== "queued").slice(-12).reverse().map((x) => view(x, now)),
    };
  },

  // Переїзд кімнати під час оновлення сайту (../handoff.js).
  pack: (copy) => [...photos].filter(([k]) => k.startsWith(copy.id + "/")).map(([k, v]) => [k, v.buf]),
  unpack(r, list) { for (const [k, buf] of list) photos.set(k, { buf, at: Date.now() }); },

  playerState(r, p, now) {
    if (p.mod) {
      const s = this.hostState(r, now);
      return { mod: true, room: s.room, settings: s.settings, guests: s.guests, pending: s.pending, shown: s.shown, queued: s.queued, recent: s.recent };
    }
    return {
      moderation: r.settings.moderation,
      emoji: p.emoji, hasPhoto: Boolean(p.photo),
      wait: Math.max(0, Math.ceil((p.nextAt - now) / 1000)),
      note: now < p.noteUntil ? p.note : "",
      mine: r.msgs.filter((x) => x.pid === p.id).slice(-4).reverse().map((x) => ({ id: x.id, text: x.text, status: x.status })),
    };
  },
};
