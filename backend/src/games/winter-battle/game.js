// Зимовий батл: сніговики (s) проти ельфів (e). Кімнати, доступ, демо й вебсокет робить ../engine.js.
// Гість не вводить ім'я: лише обирає команду, а ім'я на кшталт «Ельф 12» дає гра.
// Телефон надсилає тільки кількість: дотиків (tap) або рухів (mv). Дані датчика руху сервера не дістаються.
// Бали команди = середнє на одного гостя, тому різна кількість людей у командах не дає переваги.
const crypto = require("crypto");

const INTRO_MS = 6000; // назва конкурсу й відлік перед стартом
const PROMPTS = 6;     // скільки різних рухів у танцях (самі рухи описано на сторінках гри)
const ROUND_GOAL = 60; // скільки балів у середньому на гостя треба, щоб замкнути хоровід
// Конкурси йдуть у цьому порядку. Щоб додати новий, допишіть його сюди й на сторінки гри.
const CONTESTS = [
  { id: "snow", ms: 32000 },
  { id: "dance", ms: 60000 },
  { id: "round", ms: 60000 },
];
// Скільки коштує одна дія і скільки дій на секунду зараховуємо. Дотик замість руху дешевший,
// щоб ті, хто справді танцює, мали перевагу.
const RULES = {
  snow: { tap: { pts: 1, rate: 12 } },
  dance: { mv: { pts: 1, rate: 4 }, tap: { pts: 0.5, rate: 3 } },
  round: { mv: { pts: 1, rate: 4 }, tap: { pts: 0.5, rate: 3 } },
};
const TEAMS = ["s", "e"];
const NAMES = { s: "Сніговик", e: "Ельф" };
const isTeam = (v) => TEAMS.includes(v);
const contest = (r) => CONTESTS[r.ci];
const online = (p) => p.bot || Boolean(p.ws);
const teamOf = (r, team) => [...r.players.values()].filter((p) => p.team === team);
const count = (r, team) => teamOf(r, team).filter(online).length;

function dropOffline(r, afterMs, now = Date.now()) {
  for (const [id, p] of r.players) if (!online(p) && now - (p.off || 0) >= afterMs) r.players.delete(id);
}
function smaller(r) {
  return teamOf(r, "s").length <= teamOf(r, "e").length ? "s" : "e";
}
function setTeam(r, p, team) {
  p.team = team; p.no = ++r.seq[team]; p.name = `${NAMES[team]} ${p.no}`;
}
function toLobby(r) {
  r.phase = "lobby"; r.ci = 0; r.results = [];
  for (const p of r.players.values()) { p.n = 0; p.pts = 0; p.total = { snow: 0, dance: 0, round: 0 }; }
}
function startContest(r, ci, now) {
  r.phase = "intro"; r.ci = ci; r.until = now + INTRO_MS; r.thrown = { s: 0, e: 0 };
  for (const p of r.players.values()) { p.n = 0; p.pts = 0; p.budget = {}; }
}
// Середнє рахуємо на тих, хто в мережі або вже щось зробив: вимкнений телефон не тягне команду вниз.
function average(r, team) {
  let sum = 0, n = 0;
  for (const p of r.players.values()) if (p.team === team && (online(p) || p.pts > 0)) { sum += p.pts; n++; }
  return n ? sum / n : 0;
}
function score(r, team) {
  const avg = average(r, team);
  if (contest(r).id === "round") return Math.min(100, Math.floor((avg / ROUND_GOAL) * 1000) / 10);
  return Math.round(avg * 10) / 10;
}
function finishContest(r, api) {
  const s = score(r, "s"), e = score(r, "e");
  r.results.push({ id: contest(r).id, s, e, win: s === e ? null : s > e ? "s" : "e" });
  r.phase = "result";
  if (r.results.length === CONTESTS.length) {
    api.emit({ type: "game_finished", userId: r.hostUserId, players: [...r.players.values()].filter((p) => !p.bot).length });
  }
}
function wins(r, team) { return r.results.filter((x) => x.win === team).length; }
// Зараховує n дій, але не більше, ніж людина може зробити за цей час (захист від накрутки).
function act(r, p, kind, n, now) {
  const rule = RULES[contest(r).id][kind];
  if (!rule) return;
  const b = p.budget[kind] || (p.budget[kind] = { left: rule.rate, at: now });
  b.left = Math.min(rule.rate, b.left + ((now - b.at) / 1000) * rule.rate); b.at = now;
  const ok = Math.min(n, Math.floor(b.left));
  if (ok <= 0) return;
  b.left -= ok; p.n += ok; p.pts += ok * rule.pts; p.total[contest(r).id] += ok;
  r.thrown[p.team] += ok;
}

module.exports = {
  id: "winter-battle",
  maxPlayers: 200,
  CONTESTS, INTRO_MS,

  createState: () => ({ phase: "lobby", ci: 0, until: 0, results: [], thrown: { s: 0, e: 0 }, seq: { s: 0, e: 0 } }),
  createPlayer: () => ({ team: null, no: 0, n: 0, pts: 0, budget: {}, total: { snow: 0, dance: 0, round: 0 } }),
  onJoin(r, p, m) {
    // Повернувся зі свого телефона: команду можна змінити лише до старту.
    const wish = isTeam(m.team) ? m.team : p.team || smaller(r);
    if (!p.team || (wish !== p.team && r.phase === "lobby")) setTeam(r, p, wish);
    else p.name = `${NAMES[p.team]} ${p.no}`;
  },
  joinedInfo: (r) => ({ phase: r.phase, teams: { s: count(r, "s"), e: count(r, "e") } }),

  onPlayerMessage(r, p, m) {
    if (m.t === "team" && r.phase === "lobby" && isTeam(m.team) && m.team !== p.team) return setTeam(r, p, m.team);
    if ((m.t === "tap" || m.t === "mv") && r.phase === "play") {
      const n = Math.floor(Number(m.n));
      if (n > 0) act(r, p, m.t, Math.min(n, 20), Date.now());
    }
  },

  onHostMessage(r, m, api) {
    const now = Date.now();
    if (m.t === "start" && r.phase === "lobby") {
      dropOffline(r, 0);
      if (count(r, "s") && count(r, "e")) startContest(r, 0, now);
    } else if (m.t === "next" && r.phase === "result") {
      if (r.ci + 1 < CONTESTS.length) startContest(r, r.ci + 1, now); else r.phase = "final";
    } else if (m.t === "stop" && r.phase === "play") {
      finishContest(r, api);
    } else if (m.t === "reset") {
      toLobby(r); dropOffline(r, 0);
    } else if (m.t === "bot") {
      for (let i = 0, n = Math.max(1, Math.min(50, Math.floor(Number(m.n)) || 1)); i < n && r.players.size < this.maxPlayers; i++) {
        const id = crypto.randomBytes(4).toString("hex");
        const p = { id, name: "", hue: 0, ws: null, last: 0, bot: true, drive: 0.5 + Math.random() * 0.5, acc: 0, ...this.createPlayer() };
        setTeam(r, p, smaller(r)); r.players.set(id, p);
      }
    } else if (m.t === "nobots") {
      if (r.phase === "lobby") for (const [id, p] of r.players) if (p.bot) r.players.delete(id);
    } else if (m.t === "clear") {
      api.clearPlayers("Гру завершено ведучим."); toLobby(r); r.seq = { s: 0, e: 0 };
    } else if (m.t === "kick") {
      api.kick(m.pid, "Вас прибрав ведучий.");
    }
  },

  tick(r, now, dt, api, tick) {
    if (r.phase === "lobby" && tick % 30 === 0) dropOffline(r, 45000, now);
    if (r.phase === "intro" && now >= r.until) { r.phase = "play"; r.until = now + contest(r).ms; }
    if (r.phase === "play") {
      const kind = contest(r).id === "snow" ? "tap" : "mv", speed = kind === "tap" ? 5 : 2;
      for (const p of r.players.values()) if (p.bot) {
        p.acc += dt * speed * p.drive * (0.6 + Math.random() * 0.8);
        if (p.acc >= 1) { act(r, p, kind, Math.floor(p.acc), now); p.acc %= 1; }
      }
      const closed = contest(r).id === "round" && TEAMS.some((t) => score(r, t) >= 100);
      if (closed || now >= r.until) finishContest(r, api);
    }
    return false;
  },

  hostState(r, now) {
    const c = contest(r), last = r.results[r.results.length - 1], live = r.phase === "play" || r.phase === "intro";
    const left = Math.max(0, Math.ceil((r.until - now) / 1000));
    return {
      phase: r.phase, ci: r.ci, contest: c.id, contests: CONTESTS.map((x) => x.id), left: live ? left : 0,
      prompt: r.phase === "play" && c.id === "dance" ? Math.min(PROMPTS - 1, Math.floor((c.ms - (r.until - now)) / (c.ms / PROMPTS))) : 0,
      score: live ? { s: score(r, "s"), e: score(r, "e") } : last ? { s: last.s, e: last.e } : { s: 0, e: 0 },
      thrown: r.thrown, results: r.results, wins: { s: wins(r, "s"), e: wins(r, "e") }, count: { s: count(r, "s"), e: count(r, "e") },
      players: [...r.players.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, no: p.no, n: p.n, on: online(p), bot: p.bot })),
    };
  },

  playerState(r, p, now) {
    const h = r.phase === "play" || r.phase === "intro" ? Math.max(0, Math.ceil((r.until - now) / 1000)) : 0;
    const c = contest(r), last = r.results[r.results.length - 1];
    return {
      phase: r.phase, contest: c.id, left: h, team: p.team, no: p.no, n: p.n, total: p.total,
      prompt: r.phase === "play" && c.id === "dance" ? Math.min(PROMPTS - 1, Math.floor((c.ms - (r.until - now)) / (c.ms / PROMPTS))) : 0,
      mine: r.phase === "play" ? score(r, p.team) : 0, won: last ? last.win : null,
      results: r.results.map((x) => x.win), wins: { s: wins(r, "s"), e: wins(r, "e") }, count: { s: count(r, "s"), e: count(r, "e") },
    };
  },
};
