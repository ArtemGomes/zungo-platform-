// Вікторина вечора: питання на екрані, чотири варіанти, гості відповідають з телефонів.
// Швидка правильна відповідь дає більше очок. Вікторину ведучий складає заздалегідь (таблиця Quiz).
const crypto = require("crypto");
const demoQuiz = require("../../lib/demoQuiz");

const MAX_SCORE = 1000;
const REVEAL_MIN_MS = 800;      // коротка пауза перед відповіддю, щоб остання відповідь встигла прийти
const MIN_CORRECT = 500;        // правильна, але в останню мить

const AVATARS = 24;     // кількість смайликів-аватарок у списку клієнта (play.html)
function cleanAvatar(a) {
  const e = Number(a && a.e), c = Number(a && a.c);
  return { e: Number.isInteger(e) && e >= 0 && e < AVATARS ? e : 0, c: Number.isInteger(c) && c >= 0 && c < 360 ? c : 0 };
}
const pub = (p) => ({ id: p.id, name: p.name, hue: p.hue, av: p.av });

function correctSet(q) { return q.allCorrect ? q.options.map((_, i) => i) : [q.correct]; }
function onlinePlayers(r) { return [...r.players.values()].filter((p) => p.bot || p.ws); }
const byName = new Intl.Collator();
function ranking(r) { return [...r.players.values()].sort((a, b) => b.score - a.score || byName.compare(a.name, b.name)); }

function resetScores(r) {
  r.phase = "lobby"; r.qi = -1;
  for (const p of r.players.values()) { p.score = 0; p.answer = -1; p.gain = 0; p.prevPlace = 0; }
}
function dropOffline(r, afterMs) {
  const now = Date.now();
  for (const [id, p] of r.players) if (!p.bot && !p.ws && now - (p.off || 0) >= afterMs) r.players.delete(id);
}
// Відлік перед питанням (0, 3 або 5 с, налаштовується у вікторині), потім саме питання.
function countdownSeconds(r) { const c = r.quiz.style && r.quiz.style.countdown; return [0, 3, 5].includes(c) ? c : 3; }
function startQuestion(r, now) {
  r.qi += 1;
  for (const p of r.players.values()) { p.answer = -1; p.gain = 0; p.at = 0; }
  const cd = countdownSeconds(r);
  if (cd > 0) { r.phase = "countdown"; r.cdEnd = now + cd * 1000; r.cdTotal = cd; } else openQuestion(r, now);
}
function openQuestion(r, now) {
  r.phase = "question"; r.qStart = now; r.qEnd = now + r.quiz.answerSeconds * 1000;
  for (const p of r.players.values()) if (p.bot) p.botAt = now + 1500 + Math.random() * (r.quiz.answerSeconds * 1000 * 0.7);
}
function record(r, p, a, now) {
  if (r.phase !== "question" || p.answer !== -1 || !Number.isInteger(a) || a < 0 || a >= r.quiz.questions[r.qi].options.length) return;
  p.answer = a; p.at = now;
}
function reveal(r, now) {
  const q = r.quiz.questions[r.qi];
  const ok = correctSet(q);
  const total = r.quiz.answerSeconds * 1000;
  r.counts = q.options.map(() => 0);
  ranking(r).forEach((p, i) => { p.prevPlace = i + 1; });   // місце до цього питання, для стрілок у рейтингу
  for (const p of r.players.values()) {
    if (p.answer >= 0) r.counts[p.answer]++;
    if (p.answer >= 0 && ok.includes(p.answer)) {
      const left = Math.max(0, Math.min(1, (r.qEnd - p.at) / total));
      p.gain = Math.round(MIN_CORRECT + (MAX_SCORE - MIN_CORRECT) * left);
      p.score += p.gain;
    } else p.gain = 0;
  }
  r.phase = "reveal"; r.revealAt = now;
}

// Швидкі налаштування ведучого (за замовчуванням: питання на телефонах, персонажі, перемішані відповіді).
function cleanSettings(m) {
  const x = m && typeof m === "object" ? m : {};
  const b = (v, d) => (typeof v === "boolean" ? v : d);
  return { showQuestion: b(x.showQuestion, true), avatars: b(x.avatars, true), shuffleOptions: b(x.shuffleOptions, true), shuffleQuestions: b(x.shuffleQuestions, false) };
}
function shuffled(a) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
// «Так/Ні» не перемішуємо: порядок має лишатися звичним.
const isTrueFalse = (q) => q.options.length === 2 && q.options.every((o) => /^(так|ні|правда|неправда|вірно|хибно|true|false)(?![\p{L}])/iu.test(String(o).trim()));
function applyShuffle(questions, st) {
  let list = questions.map((q) => ({ ...q, options: q.options.slice() }));
  if (st.shuffleOptions) {
    list = list.map((q) => {
      if (isTrueFalse(q)) return q;
      const order = shuffled(q.options.map((_, i) => i));          // order[нова позиція] = стара позиція
      const out = { ...q, options: order.map((i) => q.options[i]) };
      if (!q.allCorrect && Number.isInteger(q.correct)) out.correct = order.indexOf(q.correct);
      return out;
    });
  }
  if (st.shuffleQuestions) list = shuffled(list);
  return list;
}

module.exports = {
  id: "evening-quiz",
  maxPlayers: 200,

  // Завантажує вікторину ведучого перед створенням кімнати.
  // Демо для замовника (без акаунта): готова коротка вікторина.
  prepareDemo(m) {
    const settings = cleanSettings(m.settings);
    return { settings, quiz: { ...demoQuiz, questions: applyShuffle(demoQuiz.questions, settings) } };
  },
  async prepare(m, userId, services) {
    const id = String(m.quiz || "");
    if (!id) return { error: "Оберіть вікторину для гри." };
    const quiz = await services.prisma.quiz.findFirst({ where: { id, userId } });
    if (!quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) return { error: "Вікторину не знайдено або в ній немає запитань." };
    const settings = cleanSettings(m.settings);
    return { settings, quiz: { id: quiz.id, title: quiz.title, caption: quiz.caption, theme: quiz.theme, style: quiz.style || {}, answerSeconds: quiz.answerSeconds, questions: applyShuffle(quiz.questions, settings) } };
  },

  createState: (extra) => ({ phase: "lobby", qi: -1, qStart: 0, qEnd: 0, revealAt: 0, counts: [0, 0, 0, 0], quiz: extra.quiz, settings: extra.settings || cleanSettings({}) }),
  createPlayer: (r, m) => ({ score: 0, answer: -1, gain: 0, at: 0, av: m && m.av ? cleanAvatar(m.av) : { e: Math.floor(Math.random() * AVATARS), c: Math.floor(Math.random() * 360) } }),
  onJoin(r, p, m) { if (m.av) p.av = cleanAvatar(m.av); },
  stage: (r) => (r.phase === "lobby" ? "wait" : r.phase === "podium" ? "end" : "play"),
  joinedInfo: (r) => ({ phase: r.phase, settings: r.settings, theme: r.quiz.theme, style: r.quiz.style || {}, title: r.quiz.caption || r.quiz.title }),

  onPlayerMessage(r, p, m) {
    if (m.t === "ans" && m.qi === r.qi) record(r, p, Number(m.a), Date.now());
    else if (m.t === "av" && r.phase === "lobby") p.av = cleanAvatar(m);
  },

  onHostMessage(r, m, api) {
    const now = Date.now();
    if (m.t === "start" && r.phase === "lobby") {
      dropOffline(r, 0);
      if (r.players.size > 0) { for (const p of r.players.values()) p.score = 0; r.qi = -1; startQuestion(r, now); }
    } else if (m.t === "skip" && r.phase === "question") {
      reveal(r, now);
    } else if (m.t === "next" && r.phase === "reveal") {
      if (r.qi + 1 >= r.quiz.questions.length) {
        r.phase = "podium";
        api.emit({ type: "game_finished", userId: r.hostUserId, players: [...r.players.values()].filter((p) => !p.bot).length });
      } else r.phase = "standings";      // рейтинг після кожного питання, крім останнього
    } else if (m.t === "next" && r.phase === "standings") {
      startQuestion(r, now);
    } else if (m.t === "reset") {
      dropOffline(r, 0); resetScores(r);
    } else if (m.t === "bot" && r.players.size < this.maxPlayers) {
      const id = crypto.randomBytes(4).toString("hex");
      r.players.set(id, { id, name: "Тест " + (r.players.size + 1), hue: Math.floor(Math.random() * 360), av: { e: Math.floor(Math.random() * AVATARS), c: Math.floor(Math.random() * 360) },
        score: 0, answer: -1, gain: 0, at: 0, ws: null, last: 0, bot: true, botAt: 0 });
    } else if (m.t === "clear") {
      api.clearPlayers("Гру завершено ведучим."); resetScores(r);
    } else if (m.t === "kick") {
      api.kick(m.pid, "Тебе вилучив ведучий.");
    } else if (m.t === "settings" && r.phase === "lobby") {
      // Порядок питань і відповідей уже зафіксований при створенні кімнати (prepare), тому тут
      // можна безпечно міняти лише те, що читається наживо щоразу: показ питання й аватарки.
      const x = m.settings && typeof m.settings === "object" ? m.settings : {};
      if (typeof x.showQuestion === "boolean") r.settings.showQuestion = x.showQuestion;
      if (typeof x.avatars === "boolean") r.settings.avatars = x.avatars;
    }
  },

  tick(r, now, dt, api, tick) {
    if (r.phase === "countdown" && now >= r.cdEnd) openQuestion(r, now);
    if (r.phase === "lobby" && tick % 30 === 0) dropOffline(r, 45000);
    if (r.phase === "question") {
      for (const p of r.players.values()) if (p.bot && p.answer === -1 && now >= p.botAt) record(r, p, Math.floor(Math.random() * 4), now);
      // Відповідь показується одразу, щойно відповіли всі гравці в мережі, або по закінченні таймера.
      const online = onlinePlayers(r);
      const allDone = online.length > 0 && online.every((p) => p.answer !== -1);
      if (now >= r.qEnd || (allDone && now - r.qStart > REVEAL_MIN_MS)) reveal(r, now);
    }
    return false;
  },

  hostState(r, now) {
    const q = r.qi >= 0 ? r.quiz.questions[r.qi] : null;
    const players = [...r.players.values()];
    const state = {
      phase: r.phase, settings: r.settings, theme: r.quiz.theme, style: r.quiz.style || {}, title: r.quiz.title, caption: r.quiz.caption,
      qi: r.qi, total: r.quiz.questions.length, quizId: r.quiz.id,
      players: players.map((p) => ({ ...pub(p), on: p.bot || !!p.ws, bot: p.bot })),
      answered: players.filter((p) => p.answer !== -1).length,
      timeLeft: r.phase === "question" ? Math.max(0, Math.ceil((r.qEnd - now) / 1000)) : 0,
      timeTotal: r.quiz.answerSeconds,
    };
    if (r.phase === "countdown") { state.cdLeft = Math.max(0, Math.ceil((r.cdEnd - now) / 1000)); state.cdTotal = r.cdTotal; }
    if (q && (r.phase === "question" || r.phase === "reveal")) {
      state.question = { text: q.text, options: q.options, imageId: q.imageId || null };
    }
    if (r.phase === "reveal") { state.correct = correctSet(q); state.counts = r.counts; }
    if (r.phase === "standings" || r.phase === "podium") {
      state.top = ranking(r).slice(0, 10).map((p, i) => ({ ...pub(p), score: p.score, gain: p.gain, place: i + 1, delta: p.prevPlace ? p.prevPlace - (i + 1) : 0 }));
    }
    return state;
  },

  // Місця рахуємо один раз на розсилку, а не окремо для кожного гостя.
  shared: (r) => new Map(ranking(r).map((p, i) => [p.id, i + 1])),

  playerState(r, p, now, places = this.shared(r)) {
    const q = r.qi >= 0 ? r.quiz.questions[r.qi] : null;
    const st = { av: p.av, phase: r.phase, qi: r.qi, total: r.quiz.questions.length, score: p.score, gain: p.gain,
      place: places.get(p.id) || 0, n: r.players.size, answer: p.answer, timeTotal: r.quiz.answerSeconds, avatars: r.settings.avatars };
    if (q && (r.phase === "question" || r.phase === "reveal")) { st.opts = q.options; if (r.settings.showQuestion) st.qtext = q.text; }
    if (r.phase === "countdown") st.cdLeft = Math.max(0, Math.ceil((r.cdEnd - now) / 1000));
    if (r.phase === "question") st.timeLeft = Math.max(0, Math.ceil((r.qEnd - now) / 1000));
    if (r.phase === "reveal") st.correct = correctSet(q);
    return st;
  },
};
