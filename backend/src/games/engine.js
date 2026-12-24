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
const { DEMO_COOKIE, demoUntil: guestDemoUntil } = require("../lib/guestDemo");

const TICK_MS = 33;
const HOST_EVERY = 2;     // стан ведучому: кожен 2-й тік
const PLAYER_EVERY = 5;   // стан гравцям: кожен 5-й тік
const IDLE_ROOM_MS = 6 * 3600 * 1000;
const REMOTE_EVERY = 5;    // стан пульту в телефоні: кожен 5-й тік і лише якщо щось змінилось
const UI_MAX = 24000;      // скільки символів може зайняти стан сторінки ведучого (див. повідомлення ui)
const HOST_GONE_MS = 20 * 1000; // скільки чекати після закриття сторінки ведучого, перш ніж вважати гру завершеною

// Код кімнати: 6 цифр (як PIN), легко вписати з телефона на сторінці «Приєднатися».
const GUEST_DEMO_END = "Демо на 5 хвилин завершено. Сподобалась гра? Скажіть про це своєму ведучому.";
const rid = () => String(Math.floor(100000 + Math.random() * 900000));
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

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
 *   playerState(room, player, now) — об'єкт для гравця (поле t: "me" додає рушій)
 * Пульт у телефоні (Telegram, frontend/public/tg): повідомлення «remote» з ключем пульта. Він бачить hostState
 *   і може все, що й ведучий (onHostMessage). Те, що живе лише на сторінці ведучого (звук, тема, слайд), сторінка
 *   сама надсилає повідомленням ui, а команди cmd від пульта рушій передає їй.
 * api: { send, kick(pid, msg), clearPlayers(msg), emit(event) }
 */
function attachGame(server, { game, jwtSecret, frontendUrl, canHost, onEvent, services, codeTaken, remoteUser, loginActive, elsewhere, hostGoneMs = HOST_GONE_MS }) {
  const wsPath = `/ws/${game.id}`;
  const wss = new WebSocketServer({ noServer: true, maxPayload: game.maxPayload || 2048 });
  const rooms = new Map();
  const allowedOrigin = String(frontendUrl || "").replace(/\/$/, "");
  const emit = (event) => {
    try { Promise.resolve(onEvent && onEvent({ game: game.id, ...event })).catch(() => {}); } catch { /* статистика не має ламати гру */ }
  };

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
    const userId = userIdFrom(req);
    const token = userId && readCookie(req.headers.cookie, COOKIE_NAME);
    wss.handleUpgrade(req, socket, head, (ws) => { ws.userId = userId; ws.token = token; ws.login = token ? hashToken(token) : null; ws.guestDemo = readCookie(req.headers.cookie, DEMO_COOKIE); wss.emit("connection", ws, req); });
  });

  const api = {
    send,
    emit,
    kick(room, pid, msg) {
      const p = room.players.get(pid);
      if (p) { if (p.ws) send(p.ws, { t: "err", msg: msg || "Тебе вилучив ведучий." }); room.players.delete(pid); }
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
          remotes: new Set(), ui: null, rset: 0, hostLogin: null,
          hostUserId: guest ? null : ws.userId, guest, demoUntil: 0, ...game.createState(extra) };
        rooms.set(id, r);
        emit({ type: "room_created", userId: guest ? null : ws.userId, room: id, demo: Boolean(allowed && allowed.demoUntil) });
      }
      r.demoUntil = allowed && allowed.demoUntil ? allowed.demoUntil : 0;
      r.host = ws; r.hostLogin = ws.login; r.touched = Date.now(); r.hostLeftAt = null; // повернувся (перезавантажив сторінку) — «завершено» більше не спрацює
      ws.ctx = { role: "host", room: r.id };
      return send(ws, { t: "room", id: r.id, key: r.key });
    }

    if (m.t === "join") {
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
      p.ws = ws; p.off = 0; p.last = Date.now(); r.touched = Date.now();
      ws.ctx = { role: "player", room: r.id, pid: p.id };
      return send(ws, { t: "joined", pid: p.id, hue: p.hue, ...game.joinedInfo(r) });
    }

    if (m.t === "remote") {
      let userId = null;
      try { userId = remoteUser ? await remoteUser(m.token) : null; } catch { /* вважаємо, що ключ не підходить */ }
      if (!userId) return send(ws, { t: "err", code: "auth", msg: "Пульт треба відкрити ще раз." });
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
    ws.ctx = null;
    ws.on("message", (raw) => { onMessage(ws, raw).catch(() => {}); });
    ws.on("close", () => {
      const c = ws.ctx; if (!c) return;
      const r = rooms.get(c.room); if (!r) return;
      if (c.role === "host" && r.host === ws) { r.host = null; r.hostLeftAt = Date.now(); }
      if (c.role === "remote") r.remotes.delete(ws);
      if (c.role === "player") { const p = r.players.get(c.pid); if (p && p.ws === ws) { p.ws = null; p.off = Date.now(); } }
    });
    ws.on("error", () => {});
  });

  let tick = 0, last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; tick++;
    if (tick % 30 === 0) for (const r of rooms.values()) {
      // Ведучий закрив сторінку й не повернувся протягом HOST_GONE_MS — вважаємо гру завершеною
      // (повідомлення в Telegram-бот), саму кімнату при цьому не видаляємо.
      if (r.hostLeftAt && !r.host && now - r.hostLeftAt >= hostGoneMs) {
        emit({ type: "host_left", userId: r.hostUserId, room: r.id });
        r.hostLeftAt = null;
      }
    }
    for (const r of rooms.values()) {
      if (r.demoUntil && now >= r.demoUntil) {
        if (r.host) send(r.host, { t: "err", code: "demo_end", msg: r.guest ? GUEST_DEMO_END : "Демо на 5 хвилин завершено. Щоб продовжити, відкрийте доступ — тарифи на головній сторінці." });
        for (const p of r.players.values()) if (p.ws) send(p.ws, { t: "err", msg: "Демо-гру завершено ведучим." });
        endRemotes(r, "Демо завершено.");
        rooms.delete(r.id);
        continue;
      }
      if (game.tick(r, now, dt, roomApi(r), tick)) continue;
      if (tick % HOST_EVERY === 0 && r.host) {
        send(r.host, { t: "state", ...game.hostState(r, now), rset: r.rset,
          demoLeft: r.demoUntil ? Math.max(0, Math.ceil((r.demoUntil - now) / 1000)) : null });
      }
      if (tick % REMOTE_EVERY === 0 && r.remotes.size) {
        const s = JSON.stringify({ t: "state", game: game.id, room: r.id, laptop: Boolean(r.host), ui: r.ui, s: game.hostState(r, now),
          demoLeft: r.demoUntil ? Math.max(0, Math.ceil((r.demoUntil - now) / 1000)) : null });
        for (const w of r.remotes) if (w.readyState === 1 && w.ctx.last !== s) { w.ctx.last = s; w.send(s); }
      }
      if (tick % PLAYER_EVERY === 0) {
        for (const p of r.players.values()) if (p.ws) send(p.ws, { t: "me", ...game.playerState(r, p, now) });
      }
    }
    if (tick % 600 === 0) for (const [id, r] of rooms) if (now - r.touched > IDLE_ROOM_MS) { endRemotes(r, "Цю гру вже закрито."); rooms.delete(id); }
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
          r.host = null; r.hostLeftAt = Date.now(); ws.ctx = null;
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
    close() {
      clearInterval(timer);
      for (const client of wss.clients) client.terminate();
      wss.close();
    },
  };
  return handle;
}

module.exports = { attachGame };
