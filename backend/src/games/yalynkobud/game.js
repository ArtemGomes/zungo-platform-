// Ялинкобуд: гості разом будують ялинку дотиками. Кімнати, доступ, демо й вебсокет робить ../engine.js.
// Хід гри: lobby → intro → build ⇄ event (перешкоди) → garland → final.
// Телефон надсилає тільки кількість дій: дотиків (tap), струсів (mv) або влучань (hit). Дані датчика руху
// сервера не дістаються. Ялинку завжди добудовують: якщо зал тапає мляво, наприкінці часу вона доростає сама.
const crypto = require("crypto");

const INTRO_MS = 4000;
const LOOKS = 10;               // скільки чоловічків можна обрати (рядки в img/men.png)
const LENGTHS = [3, 5, 8];      // тривалість гри у хвилинах, яку обирає ведучий
const EVENTS_IN = { 3: 3, 5: 5, 8: 8 };
const EVENTS = ["cat", "toys", "snow"]; // перешкоди йдуть по колу
const EVENT_MS = 16000;         // стільки щонайбільше триває перешкода
const GARLAND_MS = 45000;
const REST_MS = 2500;           // пауза після перешкоди, щоб гості побачили, чим вона скінчилась
const NORMAL_TPS = 3;           // дотиків на секунду, за яких ялинка росте за планом
// Дії в кожній фазі: бали за одну дію і скільки дій на секунду зараховуємо (захист від накрутки).
// Струсити кота дотиками можна, але повільніше, ніж трясти телефон.
const RULES = {
  build: { tap: { pts: 1, rate: 12 } },
  cat: { mv: { pts: 3, rate: 5, work: 1 }, tap: { pts: 2, rate: 5, work: 0.6 } },
  toys: { hit: { pts: 5, rate: 4, work: 1 } },
  snow: { hit: { pts: 3, rate: 8, work: 1 } },
  garland: { hit: { pts: 5, rate: 5, work: 1 } },
};
// Скільки роботи в середньому має зробити один гість, щоб зал упорався.
const WORK = { cat: 14, toys: 8, snow: 20, garland: 30 };

const online = (p) => p.bot || Boolean(p.ws);
const list = (r) => [...r.players.values()].filter((p) => !p.mod);
const look = (v, was) => (Number.isInteger(v) && v >= 0 && v < LOOKS ? v : was);

function dropOffline(r, afterMs, now = Date.now()) {
  for (const [id, p] of r.players) if (!online(p) && now - (p.off || 0) >= afterMs) r.players.delete(id);
}
// Скільки гостей рахуємо «робочими»: ті, хто щось робив недавно, але не менш як третина всіх у мережі.
function crew(r, now) {
  const on = list(r).filter(online);
  return Math.max(1, on.filter((p) => now - p.at < 8000).length, on.length / 3);
}
const buildMs = (r) => r.min * 60000 - INTRO_MS - GARLAND_MS * 0.7 - EVENTS_IN[r.min] * (EVENT_MS * 0.7 + REST_MS);
const stage = (r) => (r.phase === "event" ? r.ev.id : r.phase);

function toLobby(r) {
  Object.assign(r, { phase: "lobby", pct: 0, ev: null, evDone: 0, last: null, work: 0, taps: 0, garland: 0, until: 0, buildLeft: 0, rest: 0, tps: 0 });
  for (const p of r.players.values()) { p.n = 0; p.budget = {}; p.at = 0; }
}
function startEvent(r, now) {
  r.phase = "event"; r.work = 0; r.until = now + EVENT_MS;
  r.ev = { i: r.evDone, id: EVENTS[r.evDone % EVENTS.length] };
}
function endEvent(r, ok, now) {
  if (!ok) r.pct = Math.max(0, r.pct - 3);
  r.last = { i: r.ev.i, id: r.ev.id, ok }; r.evDone++; r.ev = null; r.phase = "build"; r.rest = now + REST_MS;
}
function startGarland(r, now) { r.phase = "garland"; r.pct = 100; r.ev = null; r.work = 0; r.until = now + GARLAND_MS; }
function finish(r, api) {
  r.phase = "final"; r.garland = 1;
  api.emit({ type: "game_finished", userId: r.hostUserId, players: list(r).filter((p) => !p.bot).length });
}
// Зараховує n дій, але не більше, ніж людина може зробити за цей час.
function act(r, p, kind, n, now) {
  const rules = RULES[stage(r)], rule = rules && rules[kind];
  if (!rule || now < r.rest) return;
  const key = stage(r) + kind, b = p.budget[key] || (p.budget[key] = { left: rule.rate, at: now });
  b.left = Math.min(rule.rate, b.left + ((now - b.at) / 1000) * rule.rate); b.at = now;
  const ok = Math.min(n, Math.floor(b.left));
  if (ok <= 0) return;
  b.left -= ok; p.n += ok * rule.pts; p.at = now;
  if (r.phase === "build") r.taps += ok; else r.work += ok * rule.work;
}
const done = (r, now) => Math.min(1, r.work / (WORK[stage(r)] * crew(r, now)));

module.exports = {
  id: "yalynkobud",
  maxPlayers: 200,
  LENGTHS, INTRO_MS, EVENT_MS, REST_MS, WORK, EVENTS_IN, buildMs,

  createState: () => ({ min: 5, phase: "lobby", pct: 0, ev: null, evDone: 0, last: null, work: 0, taps: 0, garland: 0, until: 0, buildLeft: 0, rest: 0, tps: 0 }),
  createPlayer: () => ({ look: Math.floor(Math.random() * LOOKS), n: 0, at: 0, budget: {} }),
  onJoin(r, p, m) {
    p.look = look(m.look, p.look);
    if (!String(m.name || "").trim()) p.name = "Майстер";
  },
  stage: (r) => (r.phase === "lobby" ? "wait" : r.phase === "final" ? "end" : "play"),
  joinedInfo: (r) => ({ phase: r.phase }),

  onPlayerMessage(r, p, m) {
    if (p.mod) return;
    if (m.t === "look") { p.look = look(m.look, p.look); return; }
    if (m.t === "tap" || m.t === "mv" || m.t === "hit") {
      const n = Math.floor(Number(m.n));
      if (n > 0) act(r, p, m.t, Math.min(n, 20), Date.now());
    }
  },

  onHostMessage(r, m, api) {
    const now = Date.now();
    if (m.t === "start" && r.phase === "lobby") {
      dropOffline(r, 0);
      if (!list(r).length) return;
      const min = r.min; toLobby(r); r.min = min; r.phase = "intro"; r.until = now + INTRO_MS; r.buildLeft = buildMs(r);
    } else if (m.t === "len" && r.phase === "lobby") {
      if (LENGTHS.includes(m.min)) r.min = m.min;
    } else if (m.t === "next") { // ведучий поспішає: одразу до гірлянди, а з неї до фіналу
      if (r.phase === "build" || r.phase === "event") startGarland(r, now);
      else if (r.phase === "garland") finish(r, api);
    } else if (m.t === "reset") {
      toLobby(r); dropOffline(r, 0);
    } else if (m.t === "bot") {
      const names = ["Марко", "Оля", "Тарас", "Іра", "Дід Іван", "Соля", "Назар", "Леся", "Юрко", "Катя"];
      for (let i = 0, n = Math.max(1, Math.min(50, Math.floor(Number(m.n)) || 1)); i < n && r.players.size < this.maxPlayers; i++) {
        const id = crypto.randomBytes(4).toString("hex"), k = r.players.size % LOOKS;
        r.players.set(id, { id, name: names[k], hue: 0, ws: null, last: 0, bot: true, drive: 0.4 + Math.random() * 0.6, acc: 0, ...this.createPlayer(), look: k });
      }
    } else if (m.t === "nobots") {
      if (r.phase === "lobby") for (const [id, p] of r.players) if (p.bot) r.players.delete(id);
    } else if (m.t === "clear") {
      api.clearPlayers("Гру завершено ведучим."); toLobby(r);
    } else if (m.t === "kick") {
      api.kick(m.pid, "Вас прибрав ведучий.");
    }
  },

  tick(r, now, dt, api, tick) {
    if (r.phase === "lobby" && tick % 30 === 0) dropOffline(r, 45000, now);
    if (r.phase === "intro" && now >= r.until) r.phase = "build";
    if (r.phase === "lobby" || r.phase === "intro" || r.phase === "final") return false;

    const s = stage(r), kind = { build: "tap", cat: "mv" }[s] || "hit", speed = { build: 5, cat: 2, toys: 1.1, snow: 2.6, garland: 1.6 }[s];
    for (const p of r.players.values()) if (p.bot) {
      p.acc += dt * speed * p.drive * (0.6 + Math.random() * 0.8);
      if (p.acc >= 1) { act(r, p, kind, Math.floor(p.acc), now); p.acc %= 1; }
    }

    if (r.phase === "build" && now >= r.rest) {
      r.buildLeft -= dt * 1000;
      // Темп залу згладжуємо, щоб ялинка росла плавно, а не ривками.
      r.tps = (r.tps || 0) + (r.taps / dt - (r.tps || 0)) * Math.min(1, dt * 0.8); r.taps = 0;
      const pace = Math.min(1.3, r.tps / crew(r, now) / NORMAL_TPS);
      const speedUp = r.buildLeft <= 0 ? 25 : (pace * 100000) / buildMs(r);
      r.pct = Math.min(100, r.pct + speedUp * dt);
      // Перешкода приходить або за ростом ялинки, або за часом: мляві гості теж мають її побачити.
      const all = EVENTS_IN[r.min], way = Math.max(r.pct / 100, 1 - r.buildLeft / buildMs(r));
      if (r.pct >= 100) startGarland(r, now);
      else if (r.evDone < all && r.buildLeft > 0 && way >= (r.evDone + 1) / (all + 1)) startEvent(r, now);
    } else if (r.phase === "event") {
      const ok = done(r, now) >= 1;
      if (ok || now >= r.until) endEvent(r, ok, now);
    } else if (r.phase === "garland") {
      r.garland = Math.max(r.garland, done(r, now));
      if (r.garland >= 1 || now >= r.until) finish(r, api);
    }
    return false;
  },

  hostState(r, now) {
    const timed = ["intro", "event", "garland"].includes(r.phase), all = list(r);
    return {
      phase: r.phase, min: r.min, lengths: LENGTHS, pct: Math.round(r.pct * 10) / 10,
      left: timed ? Math.max(0, Math.ceil((r.until - now) / 1000)) : r.phase === "build" ? Math.max(0, Math.ceil(r.buildLeft / 1000)) : 0,
      ev: r.ev, last: r.last, k: r.phase === "event" ? Math.round(done(r, now) * 100) / 100 : 0, garland: Math.round(r.garland * 1000) / 1000,
      total: all.reduce((s, p) => s + p.n, 0), count: all.filter(online).length,
      players: all.map((p) => ({ id: p.id, name: p.name, look: p.look, n: p.n, on: online(p), bot: p.bot })),
    };
  },

  playerState(r, p, now) {
    const timed = ["intro", "event", "garland"].includes(r.phase);
    // Місце рахуємо без сортування всього списку: цей стан збирають для кожного гостя.
    let place = 1, all = 0;
    for (const q of r.players.values()) if (!q.mod) { all++; if (q.n > p.n) place++; }
    return {
      phase: r.phase, ev: r.ev, last: r.last, left: timed ? Math.max(0, Math.ceil((r.until - now) / 1000)) : 0,
      pct: Math.round(r.pct * 10) / 10, k: r.phase === "event" ? Math.round(done(r, now) * 100) / 100 : 0, garland: Math.round(r.garland * 100) / 100,
      n: p.n, look: p.look, name: p.name, place, all,
    };
  },
};
