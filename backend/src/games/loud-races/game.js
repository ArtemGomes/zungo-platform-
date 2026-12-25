// Гучні перегони: правила гри. Усе спільне (кімнати, доступ, демо, вебсокет) робить ../engine.js.
// Гравці надсилають лише число 0..1 (рівень гучності), звук ніде не записується.
const crypto = require("crypto");

const SPEED = 0.03;        // частка траси за секунду на повній гучності: безперервний крик — фініш за ~34 с
const COUNTDOWN_MS = 4000; // відлік перед стартом

function dropOffline(r, afterMs) {
  const now = Date.now();
  for (const [id, p] of r.players) if (!p.bot && !p.ws && now - (p.off || 0) >= afterMs) r.players.delete(id);
}
function resetRoom(r) {
  dropOffline(r, 0);
  r.phase = "lobby"; r.winner = null; r.ranking = []; r.sec = 0;
  for (const p of r.players.values()) { p.pos = 0; p.sm = 0; p.level = 0; }
}
function rank(r) {
  return [...r.players.values()].sort((a, b) => b.pos - a.pos).map((p) => p.id);
}

module.exports = {
  id: "loud-races",
  maxPlayers: 200,

  createState: () => ({ phase: "lobby", cdEnd: 0, raceStart: 0, sec: 0, winner: null, ranking: [] }),
  createPlayer: () => ({ level: 0, sm: 0, pos: 0 }),
  stage: (r) => (r.phase === "lobby" ? "wait" : r.phase === "done" ? "end" : "play"),
  joinedInfo: (r) => ({ phase: r.phase }),

  onPlayerMessage(r, p, m) {
    if (m.t === "lvl") {
      const v = Number(m.v);
      p.level = Math.max(0, Math.min(1, isFinite(v) ? v : 0)); p.last = Date.now();
    }
  },

  onHostMessage(r, m, api) {
    if (m.t === "start" && r.phase === "lobby") dropOffline(r, 0);
    if (m.t === "start" && r.phase === "lobby" && r.players.size > 0) {
      r.phase = "countdown"; r.cdEnd = Date.now() + COUNTDOWN_MS;
    } else if (m.t === "reset") {
      resetRoom(r);
    } else if (m.t === "bot" && r.players.size < this.maxPlayers) {
      const id = crypto.randomBytes(4).toString("hex");
      r.players.set(id, { id, name: "Тест " + (r.players.size + 1), hue: Math.floor(Math.random() * 360),
        level: 0, sm: 0, pos: 0, ws: null, last: 0, bot: true, drive: 0.5 });
    } else if (m.t === "clear") {
      api.clearPlayers("Гру завершено ведучим."); resetRoom(r);
    } else if (m.t === "kick") {
      api.kick(m.pid, "Тебе вилучив ведучий.");
    }
  },

  tick(r, now, dt, api, tick) {
    if (r.phase === "lobby" && tick % 30 === 0) dropOffline(r, 45000);
    if (r.phase === "countdown" && now >= r.cdEnd) { r.phase = "race"; r.raceStart = now; }
    if (r.phase === "race") {
      for (const p of r.players.values()) {
        if (p.bot) { p.drive += (Math.random() - 0.5) * 0.25; p.drive = Math.max(0.15, Math.min(0.95, p.drive)); p.level = p.drive; }
        else if (now - p.last > 800) p.level = 0;
        p.sm += (p.level - p.sm) * 0.25;
        p.pos = Math.min(1, p.pos + SPEED * Math.pow(p.sm, 1.2) * dt);
      }
      if (![...r.players.values()].some((p) => p.bot || p.ws)) { resetRoom(r); return true; }
      const finished = [...r.players.values()].filter((p) => p.pos >= 1);
      if (finished.length) {
        r.phase = "done"; r.ranking = rank(r);
        r.winner = r.ranking[0];
        r.sec = Math.round((now - r.raceStart) / 1000);
        api.emit({ type: "race_finished", userId: r.hostUserId, room: r.id, sec: r.sec, players: [...r.players.values()].filter((p) => !p.bot).length });
      }
    }
    return false;
  },

  hostState(r, now) {
    return {
      phase: r.phase, cd: Math.max(0, Math.ceil((r.cdEnd - now) / 1000)),
      winner: r.winner, sec: r.sec, ranking: r.phase === "done" ? r.ranking : [],
      players: [...r.players.values()].map((p) => ({ id: p.id, name: p.name, hue: p.hue, pos: +p.pos.toFixed(4),
        lvl: +p.sm.toFixed(2), bot: p.bot, on: p.bot || !!p.ws })),
    };
  },

  // Місця рахуємо один раз на розсилку, а не окремо для кожного гостя.
  shared: (r) => new Map((r.phase === "done" ? r.ranking : rank(r)).map((id, i) => [id, i + 1])),

  playerState(r, p, now, places = this.shared(r)) {
    return { phase: r.phase, cd: Math.max(0, Math.ceil((r.cdEnd - now) / 1000)),
      pos: +p.pos.toFixed(3), place: places.get(p.id) || 0, n: r.players.size,
      win: r.winner === p.id, lvl: +p.sm.toFixed(2) };
  },
};
