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

const view = (x, now) => ({ id: x.id, name: x.name, text: x.text, hue: x.hue, status: x.status, at: x.at,
  left: x.status === "shown" && isFinite(x.exp) ? Math.max(0, Math.round((x.exp - now) / 1000)) : 0 });

module.exports = {
  id: "greetings-wall",
  maxPlayers: 500,
  cleanSettings,

  prepare: async (m) => ({ settings: cleanSettings(m.settings) }),
  createState: (extra) => ({ settings: (extra && extra.settings) || cleanSettings(), msgs: [], rk: crypto.randomBytes(6).toString("hex") }),
  createPlayer: () => ({ mod: false, nextAt: 0, note: "", noteUntil: 0 }),
  onJoin(r, p, m) { p.mod = Boolean(m && typeof m.rk === "string" && m.rk === r.rk); },
  joinedInfo: (r) => ({ moderation: r.settings.moderation }),

  onPlayerMessage(r, p, m) {
    const now = Date.now();
    if (p.mod) {
      if (["approve", "reject", "remove", "again", "clearscreen", "settings"].includes(m.t)) moderate(r, m, now);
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
    const msg = { id: crypto.randomBytes(4).toString("hex"), pid: p.id, name, text, hue: p.hue, status: "pending", at: now, exp: 0, shownAt: 0 };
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
      settings: r.settings, rk: r.rk, guests,
      pending: r.msgs.filter((x) => x.status === "pending").map((x) => view(x, now)),
      shown: onScreen(r).map((x) => view(x, now)),
      queued: r.msgs.filter((x) => x.status === "queued").map((x) => view(x, now)),
      recent: r.msgs.filter((x) => x.status !== "pending" && x.status !== "shown" && x.status !== "queued").slice(-12).reverse().map((x) => view(x, now)),
    };
  },

  playerState(r, p, now) {
    if (p.mod) {
      const s = this.hostState(r, now);
      return { mod: true, settings: s.settings, guests: s.guests, pending: s.pending, shown: s.shown, queued: s.queued, recent: s.recent };
    }
    return {
      moderation: r.settings.moderation,
      wait: Math.max(0, Math.ceil((p.nextAt - now) / 1000)),
      note: now < p.noteUntil ? p.note : "",
      mine: r.msgs.filter((x) => x.pid === p.id).slice(-4).reverse().map((x) => ({ id: x.id, text: x.text, status: x.status })),
    };
  },
};
