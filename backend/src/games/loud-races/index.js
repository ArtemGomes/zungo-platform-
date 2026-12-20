// Гучні перегони — ігровий сервер, вбудований у бекенд FunHost.
// Працює на тому ж HTTP-сервері через вебсокет /ws/loud-races. Кімнати живуть у пам'яті.
// Гості підключаються без акаунта, а створити кімнату (бути ведучим) може лише користувач FunHost.
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { WebSocketServer } = require("ws");
const { COOKIE_NAME } = require("../../middleware/requireAuth");

const WS_PATH = "/ws/loud-races";

// ---- налаштування гри ----
const SPEED = 0.09;        // коефіцієнт швидкості (більше — швидший фініш)
const COUNTDOWN_MS = 4000; // відлік перед стартом
const MAX_PLAYERS = 200;

const rid = () => Math.random().toString(36).slice(2, 7).toUpperCase().replace(/[O0I1L]/g, "X");
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

function newRoom(id, key) {
  return { id, key, host: null, players: new Map(), phase: "lobby", cdEnd: 0, raceStart: 0,
    winner: null, ranking: [], touched: Date.now() };
}
function dropOffline(r, afterMs) {
  const now = Date.now();
  for (const [id, p] of r.players) if (!p.bot && !p.ws && now - (p.off || 0) >= afterMs) r.players.delete(id);
}
function resetRoom(r) {
  dropOffline(r, 0);
  r.phase = "lobby"; r.winner = null; r.ranking = [];
  for (const p of r.players.values()) { p.pos = 0; p.sm = 0; p.level = 0; }
}
function rank(r) {
  return [...r.players.values()].sort((a, b) => b.pos - a.pos).map((p) => p.id);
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
 * @param server       http.Server, на якому працює бекенд
 * @param jwtSecret    секрет сесій FunHost (щоб розпізнати користувача за cookie)
 * @param frontendUrl  адреса сайту (для перевірки Origin у режимі розробки)
 * @param canHost      async (userId) => boolean — чи може користувач запускати гру
 */
function attachLoudRaces(server, { jwtSecret, frontendUrl, canHost, onEvent }) {
  const emit = (event) => { try { Promise.resolve(onEvent && onEvent(event)).catch(() => {}); } catch { /* статистика не має ламати гру */ } };
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const rooms = new Map();
  const allowedOrigin = String(frontendUrl || "").replace(/\/$/, "");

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
    if (pathname !== WS_PATH) return;
    if (!originAllowed(req)) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return socket.destroy();
    }
    const userId = userIdFrom(req);
    wss.handleUpgrade(req, socket, head, (ws) => { ws.userId = userId; wss.emit("connection", ws, req); });
  });

  async function onMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    const ctx = ws.ctx;

    if (m.t === "host") {
      if (!ws.userId) {
        return send(ws, { t: "err", code: "auth", msg: "Щоб запустити гру, увійдіть у свій акаунт FunHost." });
      }
      let allowed = false;
      try { allowed = await canHost(ws.userId); } catch { /* вважаємо, що не можна */ }
      if (!allowed) {
        return send(ws, { t: "err", code: "forbidden", msg: "Для запуску гри потрібен активний доступ і підтверджена пошта. Тарифи — на головній сторінці, питання — support@funhost.app." });
      }
      let r = m.room && rooms.get(String(m.room));
      if (!(r && r.key === m.key)) {
        let id; do { id = rid(); } while (rooms.has(id));
        r = newRoom(id, crypto.randomBytes(8).toString("hex"));
        r.hostUserId = ws.userId;
        rooms.set(id, r);
        emit({ type: "room_created", userId: ws.userId, demo: Boolean(allowed && allowed.demoUntil) });
      }
      r.demoUntil = allowed && allowed.demoUntil ? allowed.demoUntil : 0;
      r.host = ws; r.touched = Date.now();
      ws.ctx = { role: "host", room: r.id };
      return send(ws, { t: "room", id: r.id, key: r.key });
    }

    if (m.t === "join") {
      const r = rooms.get(String(m.room || "").toUpperCase());
      if (!r) return send(ws, { t: "err", msg: "Кімнату не знайдено. Скануй QR-код ще раз." });
      let p = m.pid && r.players.get(m.pid);
      if (!p) {
        if (r.players.size >= MAX_PLAYERS) return send(ws, { t: "err", msg: "У кімнаті вже забагато гравців." });
        const id = crypto.randomBytes(4).toString("hex");
        p = { id, name: "", hue: Math.floor(Math.random() * 360), level: 0, sm: 0, pos: 0, ws: null, last: 0, bot: false };
        r.players.set(id, p);
      }
      p.name = String(m.name || "Гонщик").replace(/[<>]/g, "").trim().slice(0, 14) || "Гонщик";
      p.ws = ws; p.off = 0; p.last = Date.now(); r.touched = Date.now();
      ws.ctx = { role: "player", room: r.id, pid: p.id };
      return send(ws, { t: "joined", pid: p.id, hue: p.hue, phase: r.phase });
    }

    if (!ctx) return;
    const r = rooms.get(ctx.room); if (!r) return;
    r.touched = Date.now();

    if (ctx.role === "player" && m.t === "lvl") {
      const p = r.players.get(ctx.pid); if (!p) return;
      const v = Number(m.v); p.level = Math.max(0, Math.min(1, isFinite(v) ? v : 0)); p.last = Date.now();
    }

    if (ctx.role === "host") {
      if (m.t === "start" && r.phase === "lobby") dropOffline(r, 0);
      if (m.t === "start" && r.phase === "lobby" && r.players.size > 0) {
        r.phase = "countdown"; r.cdEnd = Date.now() + COUNTDOWN_MS;
      } else if (m.t === "reset") {
        resetRoom(r);
      } else if (m.t === "bot" && r.players.size < MAX_PLAYERS) {
        const id = crypto.randomBytes(4).toString("hex");
        r.players.set(id, { id, name: "Тест " + (r.players.size + 1), hue: Math.floor(Math.random() * 360),
          level: 0, sm: 0, pos: 0, ws: null, last: 0, bot: true, drive: 0.5 });
      } else if (m.t === "clear") {
        for (const p of r.players.values()) { if (p.ws) send(p.ws, { t: "err", msg: "Гру завершено ведучим." }); }
        r.players.clear(); resetRoom(r);
      } else if (m.t === "kick") {
        const p = r.players.get(m.pid);
        if (p) { send(p.ws, { t: "err", msg: "Тебе вилучив ведучий." }); r.players.delete(m.pid); }
      }
    }
  }

  wss.on("connection", (ws) => {
    ws.ctx = null;
    ws.on("message", (raw) => { onMessage(ws, raw).catch(() => {}); });
    ws.on("close", () => {
      const c = ws.ctx; if (!c) return;
      const r = rooms.get(c.room); if (!r) return;
      if (c.role === "host" && r.host === ws) r.host = null;
      if (c.role === "player") { const p = r.players.get(c.pid); if (p && p.ws === ws) { p.ws = null; p.off = Date.now(); } }
    });
    ws.on("error", () => {});
  });

  // ---- ігровий цикл ----
  let tick = 0, last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; tick++;
    for (const r of rooms.values()) {
      if (r.demoUntil && now >= r.demoUntil) {
        if (r.host) send(r.host, { t: "err", code: "demo_end", msg: "Демо на 5 хвилин завершено. Щоб продовжити, відкрийте доступ — тарифи на головній сторінці." });
        for (const p of r.players.values()) if (p.ws) send(p.ws, { t: "err", msg: "Демо-гру завершено ведучим." });
        rooms.delete(r.id);
        continue;
      }
      if (r.phase === "lobby" && tick % 30 === 0) dropOffline(r, 45000);
      if (r.phase === "countdown" && now >= r.cdEnd) { r.phase = "race"; r.raceStart = now; }
      if (r.phase === "race") {
        for (const p of r.players.values()) {
          if (p.bot) { p.drive += (Math.random() - 0.5) * 0.25; p.drive = Math.max(0.15, Math.min(0.95, p.drive)); p.level = p.drive; }
          else if (now - p.last > 800) p.level = 0;
          p.sm += (p.level - p.sm) * 0.25;
          p.pos = Math.min(1, p.pos + SPEED * Math.pow(p.sm, 1.2) * dt);
        }
        if (![...r.players.values()].some((p) => p.bot || p.ws)) { resetRoom(r); continue; }
        const finished = [...r.players.values()].filter((p) => p.pos >= 1);
        if (finished.length) {
          r.phase = "done"; r.ranking = rank(r);
          emit({ type: "race_finished", userId: r.hostUserId, players: [...r.players.values()].filter((p) => !p.bot).length });
          r.winner = r.ranking[0];
        }
      }
      const order = r.phase === "done" ? r.ranking : rank(r);
      if (tick % 2 === 0 && r.host) {
        send(r.host, { t: "state", phase: r.phase, demoLeft: r.demoUntil ? Math.max(0, Math.ceil((r.demoUntil - now) / 1000)) : null, cd: Math.max(0, Math.ceil((r.cdEnd - now) / 1000)),
          winner: r.winner, ranking: r.phase === "done" ? r.ranking : [],
          players: [...r.players.values()].map((p) => ({ id: p.id, name: p.name, hue: p.hue, pos: +p.pos.toFixed(4),
            lvl: +p.sm.toFixed(2), bot: p.bot, on: p.bot || !!p.ws })) });
      }
      if (tick % 5 === 0) {
        for (const p of r.players.values()) if (p.ws) {
          send(p.ws, { t: "me", phase: r.phase, cd: Math.max(0, Math.ceil((r.cdEnd - now) / 1000)),
            pos: +p.pos.toFixed(3), place: order.indexOf(p.id) + 1, n: r.players.size,
            win: r.winner === p.id, lvl: +p.sm.toFixed(2) });
        }
      }
    }
    if (tick % 600 === 0) for (const [id, r] of rooms) if (now - r.touched > 6 * 3600 * 1000) rooms.delete(id);
  }, 33);

  return {
    close() {
      clearInterval(timer);
      for (const client of wss.clients) client.terminate();
      wss.close();
    },
  };
}

module.exports = { attachLoudRaces, WS_PATH };
