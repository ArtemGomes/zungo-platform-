// Спільний ігровий рушій Event Space. Він робить усе, що однакове для будь-якої гри:
//   вебсокет /ws/<id гри>, розпізнавання користувача за cookie, перевірку доступу (canHost),
//   одноразове демо на 5 хвилин, кімнати в пам'яті, підключення гостей без акаунта,
//   перепідключення, прибирання старих кімнат і події для статистики.
// Сама гра описується невеликим модулем (див. docs/new-game.md та loud-races/game.js).
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { WebSocketServer } = require("ws");
const { COOKIE_NAME } = require("../middleware/requireAuth");
const { GAME_NAMES } = require("../lib/gameNames");
const { hashToken } = require("../lib/tokens");
const report = require("./report");
const { DEMO_COOKIE, demoUntil: guestDemoUntil } = require("../lib/guestDemo");

const TICK_MS = 33;
const HOST_EVERY = 2;     // стан ведучому: кожен 2-й тік
const PLAYER_EVERY = 5;   // стан гравцям: кожен 5-й тік
const IDLE_ROOM_MS = 6 * 3600 * 1000;
const REMOTE_EVERY = 5;    // стан пульту в телефоні: кожен 5-й тік і лише якщо щось змінилось
const UI_MAX = 24000;      // скільки символів може зайняти стан сторінки ведучого (див. повідомлення ui)
const SAME_EVERY_MS = 1000;   // стан гостя, у якому нічого не змінилося, повторюємо лише раз на секунду: телефон бачить, що зв'язок живий
const HOST_SAME_MS = 500;     // те саме для сторінки ведучого
const SLOW_PLAYER = 64 * 1024, SLOW_HOST = 1024 * 1024; // стільки байтів чекає у слабкому зв'язку, після чого нові стани пропускаємо
const PING_MS = 25 * 1000;    // двічі без відповіді — з'єднання мертве
const HOLD_MS = 15000;        // скільки щонайбільше гра після оновлення сайту чекає, поки всі підключаться знову
const HOLD_HOST_MS = 4000;    // а якщо ведучий уже тут, решту гостей чекаємо лише стільки
const HOST_GONE_MS = 20 * 1000; // скільки чекати після закриття сторінки ведучого, перш ніж вважати гру завершеною

// Код кімнати: 6 цифр (як PIN), легко вписати з телефона на сторінці «Приєднатися».
const GUEST_DEMO_END = "Демо на 5 хвилин завершено. Сподобалась гра? Скажіть про це своєму ведучому.";
const rid = () => String(Math.floor(100000 + Math.random() * 900000));
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

// Стан можна пропустити: слідом прийде новіший. Однаковий стан не повторюємо частіше, ніж раз на keepMs.
function sendState(ws, o, now, keepMs) {
  const s = JSON.stringify(o);
  if (ws.lastState === s && now - ws.lastStateAt < keepMs) return;
  ws.lastState = s; ws.lastStateAt = now; ws.send(s);
}
const canSend = (ws, limit) => ws && ws.readyState === 1 && ws.bufferedAmount <= limit;

// Зсуває всі моменти часу в стані кімнати (кінець таймера, початок раунду) на delta: пауза не з'їдає час гри.
function shiftTimes(o, delta, now = Date.now(), seen = new Set()) {
  if (!o || typeof o !== "object" || seen.has(o) || Buffer.isBuffer(o)) return;
  seen.add(o);
  const isTime = (v) => typeof v === "number" && Math.abs(v - now) < 2 * 86400 * 1000;
  const entries = o instanceof Map ? [...o] : o instanceof Set ? [...o].map((v) => [null, v]) : Object.entries(o);
  for (const [k, v] of entries) {
    if (v && typeof v === "object") shiftTimes(v, delta, now, seen);
    else if (isTime(v) && !(o instanceof Set)) { if (o instanceof Map) o.set(k, v + delta); else o[k] = v + delta; }
  }
}

function readCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

/**
 * Модуль гри (game) має:
 *   id                      — id гри (збігається з id у каталозі, шлях /ws/<id>)
 *   maxPlayers              — ліміт гравців у кімнаті
 *   noGuests                — (необов'язково) помічник ведучого без гостей: у каталозі його немає, за кодом до нього не зайти
 *   nameMax                 — (необов'язково) найбільша довжина імені гостя, типово 14
 *   publicInfo(room)        — (необов'язково) що телефон гостя може знати до входу (GET /api/rooms/:code)
 *   prepare(m, userId, services) — (необов'язково) async: підготовка перед створенням кімнати, може повернути { error }
 *   prepareDemo(m)          — (необов'язково) замість prepare для демо замовника без акаунта (сторінка ведучого /p/…)
 *   createState(extra)      — початковий стан кімнати (об'єкт, додається до кімнати)
 *   createPlayer(room, m)   — додаткові поля нового гравця
 *   joinedInfo(room)        — що додати у відповідь "joined" (наприклад { phase })
 *   onPlayerMessage(room, player, m, api)
 *   onHostMessage(room, m, api)
 *   tick(room, now, dt, api) — повертає true, якщо кімнату треба пропустити в цьому тіку
 *   hostState(room, now)    — об'єкт для ведучого (поле t: "state" додає рушій)
 *   playerState(room, player, now, shared) — об'єкт для гравця (поле t: "me" додає рушій)
 *   stage(room)             — етап гри для звіту адміністратора (./report.js): "wait" (збираємось), "play" (граємо) або "end" (фінал).
 *                             Гра без раундів, яка триває, поки відкрита (стіна, ялинка), цього методу не має.
 *   guestOver(room, player) — (необов'язково) для цього гостя гра вже скінчилась (вибув), хоча інші ще грають
 *   shared(room, now)       — (необов'язково) спільне для всіх гостей (наприклад, таблиця місць): рахується один раз на розсилку
 *   pack(copy) / unpack(room, photos, services) — (необов'язково) переїзд кімнати під час оновлення сайту: які фото взяти з собою
 *     і як їх повернути. Стан кімнати переїжджає сам; функції в ньому треба прибрати в pack і відновити в unpack.
 * Пульт у телефоні (Telegram, frontend/public/tg): повідомлення «remote» з ключем пульта. Він бачить hostState
 *   і може все, що й ведучий (onHostMessage). Те, що живе лише на сторінці ведучого (звук, тема, слайд), сторінка
 *   сама надсилає повідомленням ui, а команди cmd від пульта рушій передає їй.
 * api: { send, kick(pid, msg), clearPlayers(msg), emit(event) }
 */
function attachGame(server, { game, jwtSecret, frontendUrl, canHost, onEvent, onReport, services, codeTaken, remoteUser, loginActive, elsewhere, awaitRoom, hostGoneMs = HOST_GONE_MS, pingMs = PING_MS }) {
  const wsPath = `/ws/${game.id}`;
  const wss = new WebSocketServer({ noServer: true, maxPayload: game.maxPayload || 2048 });
  const rooms = new Map();
  const allowedOrigin = String(frontendUrl || "").replace(/\/$/, "");
  // Помилка в одній кімнаті не має зупиняти інші ігри. Пишемо в журнал не частіше разу на хвилину.
  let failedAt = 0, draining = false, slots = 0;
  const failed = (e, r) => { if (Date.now() - failedAt > 60000) { failedAt = Date.now(); console.error(`гра ${game.id}, кімната ${r ? r.id : "?"}:`, e); } };
  // Після оновлення сайту кімната може ще переїжджати зі старого сервера: трохи чекаємо на неї.
  const arrive = async (ws, code) => { if (awaitRoom && code && !rooms.has(String(code))) await awaitRoom(String(code), () => rooms.has(String(code)) || ws.readyState !== 1); };
  const emit = (event) => {
    try { Promise.resolve(onEvent && onEvent({ game: game.id, ...event })).catch(() => {}); } catch { /* статистика не має ламати гру */ }
  };

  // Звіт про гру (./report.js): відкрита, поки є сторінка ведучого або ми ще чекаємо, що вона повернеться.
  const isOpen = (r) => Boolean(r.host || r.hostLeftAt);
  const reportRow = (r) => ({ ...report.summary(r.report), game: game.id, room: r.id, userId: r.hostUserId, demo: Boolean(r.guest || r.demoUntil) });
  const saveReport = (r) => {
    if (!onReport || draining) return;
    try { Promise.resolve(onReport(reportRow(r))).catch(() => {}); } catch { /* звіт не має ламати гру */ }
  };
  const hostGone = (r) => { r.host = null; r.hostLeftAt = Date.now(); r.report.endedAt = report.sec(); };

  function originAllowed(req) {
    const origin = req.headers.origin;
    if (!origin) return true; // не браузерні клієнти
    try { return new URL(origin).host === req.headers.host || origin === allowedOrigin; } catch { return false; }
  }
  function userIdFrom(req) {
    const token = readCookie(req.headers.cookie, COOKIE_NAME);
    if (!token) return null;
    try { return jwt.verify(token, jwtSecret).sub || null; } catch { return null; }
  }

  server.on("upgrade", (req, socket, head) => {
    let pathname;
    try { pathname = new URL(req.url, "http://localhost").pathname; } catch { return; }
    if (pathname !== wsPath) return;
    if (!originAllowed(req)) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return socket.destroy();
    }
    if (draining) { // цей сервер уже зупиняється: браузер спробує ще раз і потрапить на новий
      socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
      return socket.destroy();
    }
    const userId = userIdFrom(req);
    const token = userId && readCookie(req.headers.cookie, COOKIE_NAME);
    wss.handleUpgrade(req, socket, head, (ws) => { ws.userId = userId; ws.token = token; ws.login = token ? hashToken(token) : null; ws.guestDemo = readCookie(req.headers.cookie, DEMO_COOKIE); wss.emit("connection", ws, req); });
  });

  const api = {
    send,
    emit,
    kick(room, pid, msg) {
      const p = room.players.get(pid);
      if (p) { if (p.ws) { send(p.ws, { t: "err", msg: msg || "Тебе вилучив ведучий." }); report.leave(room.report, p.ws); } room.players.delete(pid); }
    },
    clearPlayers(room, msg) {
      for (const p of room.players.values()) if (p.ws) send(p.ws, { t: "err", msg: msg || "Гру завершено ведучим." });
      room.players.clear();
    },
  };
  const endRemotes = (room, msg) => { for (const w of room.remotes) { w.ctx = null; send(w, { t: "err", code: "gone", msg }); } room.remotes.clear(); };
  const roomApi = (room) => ({
    send, emit,
    kick: (pid, msg) => api.kick(room, pid, msg),
    clearPlayers: (msg) => api.clearPlayers(room, msg),
  });

  async function onMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    const ctx = ws.ctx;

    if (m.t === "host") {
      // Демо зі сторінки ведучого: дозвіл дає підписаний cookie, акаунт не потрібен.
      const guest = m.guestDemo === true;
      const guestUntil = guest ? guestDemoUntil(ws.guestDemo, jwtSecret, game.id) : 0;
      if (guest && !guestUntil) return send(ws, { t: "err", code: "demo_end", msg: GUEST_DEMO_END });
      if (!guest && !ws.userId) {
        return send(ws, { t: "err", code: "auth", msg: "Щоб запустити гру, увійдіть у свій акаунт Event Space." });
      }
      await arrive(ws, m.room);
      const own = () => { const x = m.room && rooms.get(String(m.room)); return x && x.key === m.key ? x : null; };
      // Вхід завершили з іншого пристрою. Гру, яка вже йде, це не обриває: її сторінка підключається далі.
      if (!guest && !own() && loginActive && !(await loginActive(ws.token))) {
        return send(ws, { t: "err", code: "auth", msg: "На цьому пристрої вийшли з акаунта. Увійдіть ще раз, щоб запустити гру." });
      }
      // Ігри акаунта йдуть лише з одного компʼютера. Кілька вкладок одного браузера — це той самий компʼютер.
      const otherHosts = () => (guest ? [] : (elsewhere || handle.elsewhere)(ws.userId, ws.login));
      const busy = () => {
        const other = m.takeover === true ? null : otherHosts()[0];
        if (other) send(ws, { t: "err", code: "busy", msg: `Гра «${GAME_NAMES[other.game] || other.game}» вже йде на іншому комп’ютері з цього акаунта. Вести ігри можна лише з одного комп’ютера одночасно. Якщо почати тут, там гра зупиниться.` });
        return Boolean(other);
      };
      if (busy()) return; // до canHost: він запускає відлік «дня» й демо
      let allowed = guest ? { demoUntil: guestUntil } : false;
      if (!guest) try { allowed = await canHost(ws.userId); } catch { /* вважаємо, що не можна */ }
      if (!allowed) {
        return send(ws, { t: "err", code: "forbidden", msg: "Для запуску гри потрібен активний доступ і підтверджена пошта. Тарифи — на головній сторінці, питання — support@funhost.app." });
      }
      let r = own(), extra;
      if (!r) {
        extra = {};
        if (guest && game.prepareDemo) extra = game.prepareDemo(m);
        else if (game.prepare) {
          try { extra = await game.prepare(m, ws.userId, services || {}); } catch { extra = { error: "Не вдалося підготувати гру. Спробуйте ще раз." }; }
          if (extra && extra.error) return send(ws, { t: "err", code: "setup", msg: extra.error });
        }
      }
      if (busy()) return; // поки готували гру, її могли почати на іншому компʼютері
      for (const other of otherHosts()) other.stop();
      if (!r) {
        let id; do { id = rid(); } while (rooms.has(id) || (codeTaken && codeTaken(id)));
        r = { id, key: crypto.randomBytes(8).toString("hex"), host: null, players: new Map(), touched: Date.now(),
          remotes: new Set(), slot: slots++, ui: null, rset: 0, hostLogin: null,
          hostUserId: guest ? null : ws.userId, guest, demoUntil: 0, report: report.create(game.stage ? "wait" : "free"), ...game.createState(extra) };
        rooms.set(id, r);
        emit({ type: "room_created", userId: guest ? null : ws.userId, room: id, demo: Boolean(allowed && allowed.demoUntil) });
      }
      r.demoUntil = allowed && allowed.demoUntil ? allowed.demoUntil : 0;
      const opened = !isOpen(r); // нова гра або та, яку вже вважали закритою
      r.host = ws; r.report.endedAt = null; r.hostLogin = ws.login; r.touched = Date.now(); r.hostLeftAt = null; // повернувся (перезавантажив сторінку) — «завершено» більше не спрацює
      if (opened) saveReport(r);
      ws.ctx = { role: "host", room: r.id };
      return send(ws, { t: "room", id: r.id, key: r.key });
    }

    if (m.t === "join") {
      await arrive(ws, String(m.room || "").toUpperCase());
      if (ws.readyState !== 1) return;
      const r = rooms.get(String(m.room || "").toUpperCase());
      if (!r) return send(ws, { t: "err", msg: "Кімнату не знайдено. Скануй QR-код ще раз." });
      let p = m.pid && r.players.get(m.pid);
      if (!p) {
        if (r.players.size >= (r.cap || game.maxPlayers)) return send(ws, { t: "err", msg: "У кімнаті вже забагато гравців." });
        const id = crypto.randomBytes(4).toString("hex");
        p = { id, name: "", hue: Math.floor(Math.random() * 360), ws: null, last: 0, bot: false, ...game.createPlayer(r, m) };
        r.players.set(id, p);
      }
      p.name = String(m.name || "Гонщик").replace(/[<>]/g, "").trim().slice(0, game.nameMax || 14) || "Гонщик";
      if (game.onJoin) game.onJoin(r, p, m);
      if (!p.mod) report.join(r.report, p, m.pid, ws);
      p.ws = ws; p.off = 0; p.last = Date.now(); r.touched = Date.now();
      ws.ctx = { role: "player", room: r.id, pid: p.id };
      return send(ws, { t: "joined", pid: p.id, hue: p.hue, ...game.joinedInfo(r) });
    }

    if (m.t === "remote") {
      let userId = null;
      try { userId = remoteUser ? await remoteUser(m.token) : null; } catch { /* вважаємо, що ключ не підходить */ }
      if (!userId) return send(ws, { t: "err", code: "auth", msg: "Пульт треба відкрити ще раз." });
      await arrive(ws, m.room);
      const r = roomOf(m.room, userId);
      if (!r) return send(ws, { t: "err", code: "gone", msg: "Цю гру вже закрито." });
      if (ws.readyState !== 1) return;
      if (ws.ctx && ws.ctx.role === "remote") rooms.get(ws.ctx.room)?.remotes.delete(ws);
      ws.ctx = { role: "remote", room: r.id, userId, last: "" };
      r.remotes.add(ws);
      return;
    }

    if (!ctx) return;
    if (ctx.role === "remote" && m.t === "ping") return send(ws, { t: "pong" });
    const r = rooms.get(ctx.room); if (!r) return;
    r.touched = Date.now();
    if (ctx.role === "player") {
      const p = r.players.get(ctx.pid);
      if (p) game.onPlayerMessage(r, p, m, roomApi(r));
    } else if (ctx.role === "host" && r.host === ws) {
      if (m.t === "ui") { if (m.ui && typeof m.ui === "object" && JSON.stringify(m.ui).length <= UI_MAX) r.ui = m.ui; return; }
      game.onHostMessage(r, m, roomApi(r));
    } else if (ctx.role === "remote") {
      if (m.t === "cmd") return send(r.host, { ...m, t: "cmd" });
      if (["settings", "theme", "trig"].includes(m.t)) r.rset++; // сторінка ведучого побачить, що налаштування змінив пульт
      game.onHostMessage(r, m, roomApi(r));
    }
  }

  wss.on("connection", (ws) => {
    ws.ctx = null; ws.silent = 0;
    ws.on("pong", () => { ws.silent = 0; });
    ws.on("message", (raw) => { ws.silent = 0; onMessage(ws, raw).catch((e) => failed(e, ws.ctx && rooms.get(ws.ctx.room))); });
    ws.on("close", () => {
      const c = ws.ctx; if (!c) return;
      const r = rooms.get(c.room); if (!r) return;
      if (c.role === "host" && r.host === ws) hostGone(r);
      if (c.role === "remote") r.remotes.delete(ws);
      if (c.role === "player") { const p = r.players.get(c.pid); report.leave(r.report, ws, p && game.guestOver && game.guestOver(r, p)); if (p && p.ws === ws) { p.ws = null; p.off = Date.now(); } }
    });
    ws.on("error", () => {});
  });

  // Телефон зник без прощання (сіла батарея, вимкнули Wi-Fi): без перевірки він годинами рахувався б «у грі».
  const pinger = setInterval(() => {
    for (const ws of wss.clients) { if (ws.silent >= 2) ws.terminate(); else { ws.silent++; try { ws.ping(); } catch { /* вже закрито */ } } }
  }, pingMs);

  // Кімната щойно переїхала: гра стоїть, поки ведучий і гості підключаться знову. Повертає true, коли можна грати далі.
  function settled(r, now) {
    const h = r.hold;
    if (r.host && !h.hostAt) h.hostAt = now;
    let back = 0;
    for (const id of h.online) { const p = r.players.get(id); if (p && p.ws) back++; }
    const ready = (r.host || !h.host) && (back >= h.online.length * 0.9 || now - (h.hostAt || h.at) >= HOLD_HOST_MS);
    if (!ready && now - h.at < HOLD_MS) return false;
    r.hold = null;
    shiftTimes(r, now - h.at, now);
    return true;
  }

  let tick = 0, last = Date.now();
  function runTick(r, now, dt) {
    const skip = game.tick(r, now, dt, roomApi(r), tick);
    if (game.stage) report.setStage(r.report, game.stage(r));
    return skip;
  }
  const timer = setInterval(() => {
    const now = Date.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; tick++;
    if (tick % 30 === 0) for (const r of rooms.values()) {
      // Ведучий закрив сторінку й не повернувся протягом HOST_GONE_MS — вважаємо гру завершеною
      // (повідомлення в Telegram-бот), саму кімнату при цьому не видаляємо.
      if (r.hostLeftAt && !r.host && now - r.hostLeftAt >= hostGoneMs) {
        emit({ type: "host_left", userId: r.hostUserId, room: r.id });
        r.hostLeftAt = null;
        saveReport(r);
      }
    }
    if (draining) return;
    for (const r of rooms.values()) try {
      if (r.demoUntil && now >= r.demoUntil) {
        if (r.host) send(r.host, { t: "err", code: "demo_end", msg: r.guest ? GUEST_DEMO_END : "Демо на 5 хвилин завершено. Щоб продовжити, відкрийте доступ — тарифи на головній сторінці." });
        for (const p of r.players.values()) if (p.ws) send(p.ws, { t: "err", msg: "Демо-гру завершено ведучим." });
        endRemotes(r, "Демо завершено.");
        r.report.endedAt = r.report.endedAt || report.sec(); saveReport(r);
        rooms.delete(r.id);
        continue;
      }
      if ((!r.hold || settled(r, now)) && runTick(r, now, dt)) continue;
      const turn = tick + r.slot; // кімнати розсилають стан по черзі, а не всі в одну мить
      if (turn % HOST_EVERY === 0 && canSend(r.host, SLOW_HOST)) {
        sendState(r.host, { t: "state", ...game.hostState(r, now), rset: r.rset,
          demoLeft: r.demoUntil ? Math.max(0, Math.ceil((r.demoUntil - now) / 1000)) : null }, now, HOST_SAME_MS);
      }
      if (turn % REMOTE_EVERY === 0 && r.remotes.size) {
        const s = JSON.stringify({ t: "state", game: game.id, room: r.id, laptop: Boolean(r.host), ui: r.ui, s: game.hostState(r, now),
          demoLeft: r.demoUntil ? Math.max(0, Math.ceil((r.demoUntil - now) / 1000)) : null });
        for (const w of r.remotes) if (canSend(w, SLOW_HOST) && w.ctx.last !== s) { w.ctx.last = s; w.send(s); }
      }
      if (turn % PLAYER_EVERY === 0 && r.players.size) {
        const shared = game.shared ? game.shared(r, now) : undefined;
        for (const p of r.players.values()) if (canSend(p.ws, SLOW_PLAYER)) sendState(p.ws, { t: "me", ...game.playerState(r, p, now, shared) }, now, SAME_EVERY_MS);
      }
    } catch (e) { failed(e, r); }
    if (tick % 600 === 0) for (const [id, r] of rooms) if (now - r.touched > IDLE_ROOM_MS) {
      if (isOpen(r)) { r.report.endedAt = r.report.endedAt || report.sec(); saveReport(r); }
      endRemotes(r, "Цю гру вже закрито."); rooms.delete(id); }
  }, TICK_MS);

  // Пульт модератора з Telegram-бота: «віртуальний» гравець без справжнього сокета (ws: null),
  // тому рушій його ніколи нікуди не шле й не рахує серед гостей (фільтр !p.mod лишається коректним).
  function modOf(r) {
    let p = r.players.get("tgbot");
    if (!p) { p = { id: "tgbot", name: "Пульт Telegram", hue: 0, ws: null, last: Date.now(), bot: true, ...game.createPlayer(r, {}) }; p.mod = true; r.players.set("tgbot", p); }
    return p;
  }
  // Авторизація для бота — та сама людина, що запустила гру (hostUserId кімнати),
  // а не ключ пульта: так Telegram-акаунт керує лише своїми власними кімнатами.
  function roomOf(code, userId) {
    const r = rooms.get(String(code));
    if (!r || r.hostUserId !== userId) return null;
    return r;
  }

  const handle = {
    wsPath,
    gameId: game.id,
    hasRoom: (code) => rooms.has(String(code)),
    // Прочитати щось із кімнати за кодом: fn(room) або null, якщо її немає.
    peek(code, fn) { const r = rooms.get(String(code)); return r ? fn(r) : null; },
    // Кімната з відкритою сторінкою ведучого за умовою (наприклад, для певного свята); остання з відповідних.
    findRoom(test) {
      let found = null;
      for (const r of rooms.values()) if (r.host && test(r) && (!found || r.touched > found.touched)) found = r;
      return found ? found.id : null;
    },
    eventOf: (code) => rooms.get(String(code))?.eventId || null,
    // Код активної кімнати цього користувача в цій грі (або null) — для /pult у Telegram-боті.
    findByHost(userId) {
      for (const r of rooms.values()) if (r.hostUserId === userId) return r.id;
      return null;
    },
    // Усі активні кімнати цього акаунта в межах цієї гри (один акаунт може запустити кілька
    // кімнат одночасно, наприклад з різних вкладок) — для перемикача кімнат у Telegram-пульті.
    findAllByHost(userId) {
      const out = [];
      for (const r of rooms.values()) if (r.hostUserId === userId) out.push({ id: r.id, touched: r.touched });
      return out.sort((a, b) => b.touched - a.touched).map((x) => x.id);
    },
    // Кімнати цього акаунта для списку в пульті.
    roomsOf(userId) {
      return [...rooms.values()].filter((r) => userId && r.hostUserId === userId)
        .map((r) => ({ game: game.id, room: r.id, laptop: Boolean(r.host), login: r.hostLogin, touched: r.touched }));
    },
    // Кімнати цього акаунта, які зараз веде інший компʼютер. stop() відпускає сторінку ведучого, а кімната з гостями
    // лишається: якщо гру перенесли помилково, на першому компʼютері її можна продовжити.
    elsewhere(userId, login) {
      return [...rooms.values()].filter((r) => r.host && r.hostUserId && r.hostUserId === userId && r.hostLogin !== login).map((r) => ({
        game: game.id,
        stop() {
          const ws = r.host;
          hostGone(r); ws.ctx = null;
          send(ws, { t: "err", code: "moved", msg: "Ігри з цього акаунта щойно почали вести на іншому комп’ютері, тому тут гру зупинено. Якщо це були не ви, змініть пароль у профілі." });
        },
      }));
    },
    // Telegram відвʼязали: відкриті пульти цього акаунта більше не керують грою.
    dropRemotes(userId) {
      for (const r of rooms.values()) if (r.hostUserId === userId) endRemotes(r, "Telegram відвʼязано від акаунта Event Space.");
    },
    // Лічильники для моніторингу: скільки кімнат, ведучих і гравців онлайн (без імен).
    stats() {
      let players = 0, hosts = 0, total = 0;
      for (const r of rooms.values()) { if (r.host) hosts++; for (const p of r.players.values()) { total++; if (p.ws) players++; } }
      return { rooms: rooms.size, hosts, players, registered: total };
    },
    // Звіти відкритих зараз ігор: рядок для бази й скільки гостей на зв'язку.
    openReports: () => [...rooms.values()].filter(isOpen).map((r) => ({ row: reportRow(r), on: r.report.on })),
    sampleReports(s, stepSec) { for (const r of rooms.values()) if (isOpen(r)) report.addServer(r.report, s, stepSec); },
    // Стан і дії для пульта модератора з Telegram-бота. userId має збігатися з hostUserId
    // кімнати (тобто це саме той акаунт, що запустив гру); інакше — null/false.
    modState(code, userId) {
      const r = roomOf(code, userId);
      if (!r) return null;
      return game.playerState(r, modOf(r), Date.now());
    },
    modAction(code, userId, message) {
      const r = roomOf(code, userId);
      if (!r) return false;
      r.touched = Date.now();
      game.onPlayerMessage(r, modOf(r), message, roomApi(r));
      return true;
    },
    // Переїзд на новий сервер під час оновлення сайту (./handoff.js).
    codes: () => [...rooms.values()].filter((r) => r.host || Date.now() - r.touched < 30 * 60 * 1000).map((r) => r.id),
    // Гра завмирає: далі її веде новий сервер.
    freeze() { draining = true; },
    // Копія кімнати без з'єднань і фото, які поїдуть разом із нею.
    packRoom(id) {
      const r = rooms.get(id); if (!r) return null;
      const online = [...r.players.values()].filter((p) => p.ws).map((p) => p.id);
      const copy = { ...r, host: null, remotes: null, hold: null, players: new Map([...r.players].map(([k, p]) => [k, { ...p, ws: null }])) };
      const photos = game.pack ? game.pack(copy) : [];
      return { room: { room: copy, online, host: Boolean(r.host), at: Date.now() }, photos };
    },
    async unpackRoom({ room: r, online, host, at }, photos) {
      const now = Date.now(), here = new Set(online);
      shiftTimes(r, now - at, now);
      Object.assign(r, { remotes: new Set(), slot: slots++, touched: now, hostLeftAt: host ? now : null, hold: { at: now, hostAt: 0, host, online } });
      for (const p of r.players.values()) if (here.has(p.id)) p.off = now;
      r.report = r.report || report.create(game.stage ? "wait" : "free"); // кімната з версії сайту, яка звітів ще не вела
      report.moved(r.report);
      if (host) r.report.endedAt = report.sec();
      if (game.unpack) await game.unpack(r, photos, services || {});
      r.hold.at = Date.now();
      if (!rooms.has(r.id)) rooms.set(r.id, r);
    },
    // 1012 — «сервер перезапускається»: сторінки підключаються знову самі.
    disconnect() { for (const ws of wss.clients) ws.close(1012); },
    close() {
      clearInterval(timer); clearInterval(pinger);
      for (const client of wss.clients) client.terminate();
      wss.close();
    },
  };
  return handle;
}

module.exports = { attachGame, shiftTimes };
