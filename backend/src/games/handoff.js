// Оновлення сайту без обриву ігор. Кімнати живуть у пам'яті сервера, а кожне оновлення запускає новий сервер і зупиняє старий.
// Старий сервер (сигнал SIGTERM) на кілька секунд кладе кімнати й фото в таблицю GameTransfer і розриває з'єднання.
// Новий сервер одразу забирає їх звідти й стирає, а сторінки ведучого й гостей підключаються до нього самі.
// Дані зашифровано ключем із JWT_SECRET: у базі та її резервних копіях немає імен і фото гостей у відкритому вигляді.
// Щоб старий сервер встиг це зробити, у Railway потрібна змінна RAILWAY_DEPLOYMENT_DRAINING_SECONDS (docs/deploy-railway.md).
const crypto = require("crypto");
const v8 = require("v8");

const WINDOW_MS = 3 * 60 * 1000;     // скільки після запуску шукаємо кімнати попереднього сервера
const EARLY_MS = 60 * 1000;          // старий сервер міг ще не оголосити свої кімнати
const UNKNOWN_WAIT_MS = 8 * 1000;    // стільки чекає гість, про чию кімнату ще нічого не відомо
const COMING_WAIT_MS = 40 * 1000;    // стільки чекає гість, чия кімната вже в дорозі
const STALE_MS = 10 * 60 * 1000;     // покинуте після збою стираємо, не відновлюючи
const POLL_MS = 500;
const CHUNK = 4 * 1024 * 1024;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createHandoff({ prisma, handles, secret, log = console }) {
  const key = crypto.createHash("sha256").update(`game-transfer:${secret}`).digest();
  const seal = (o) => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv);
    const body = Buffer.concat([c.update(v8.serialize(o)), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]);
  };
  const open = (data) => {
    const b = Buffer.from(data), d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return v8.deserialize(Buffer.concat([d.update(b.subarray(28)), d.final()]));
  };
  const table = prisma.gameTransfer;
  const coming = new Set();          // кімнати, які старий сервер оголосив, але ще не передав
  const startedAt = Date.now();
  let looking = false, timer = null, busy = null, leaving = null;

  // ---- новий сервер ----
  async function take(room) {
    const rows = await table.findMany({ where: { room }, orderBy: { part: "asc" } });
    await table.deleteMany({ where: { room } });
    const [head, ...rest] = rows;
    const handle = head && handles.find((h) => h.gameId === head.game);
    if (handle) await handle.unpackRoom(open(head.data), rest.flatMap((r) => open(r.data)));
  }
  async function look() {
    await table.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - STALE_MS) } } });
    const heads = await table.findMany({ where: { part: 0 }, select: { room: true, ready: true } });
    for (const h of heads) coming.add(h.room);
    await Promise.all(heads.filter((h) => h.ready).map(async ({ room }) => {
      try { await take(room); } catch (e) { log.error(`кімната ${room} не переїхала:`, e.message); }
      coming.delete(room);
    }));
  }
  function start() {
    looking = true;
    const step = () => {
      busy = look().catch((e) => log.error("переїзд кімнат:", e.message)).finally(() => {
        busy = null;
        if (looking && Date.now() - startedAt < WINDOW_MS) { timer = setTimeout(step, POLL_MS); timer.unref(); } else looking = false;
      });
    };
    step();
  }
  // Чекає, доки кімната приїде (done() стане true). Якщо чекати немає чого, повертається одразу.
  async function awaitRoom(code, done) {
    const from = Date.now();
    while (looking && !done()) {
      const waited = Date.now() - from;
      if (coming.has(code) ? waited > COMING_WAIT_MS : waited > UNKNOWN_WAIT_MS || Date.now() - startedAt > EARLY_MS) return;
      await sleep(100);
    }
  }

  // ---- старий сервер ----
  async function send(rooms, deadline) {
    const sent = new Set(), parts = new Map();
    const nameOf = (room, item) => `${room}|${item.filter((x) => typeof x === "string").join("|")}`;
    // Фото їдуть першими, поки гра ще триває: у них майже вся вага.
    const photos = async (room, game, list) => {
      let pack = [], size = 0;
      const flush = async () => {
        if (!pack.length) return;
        const part = (parts.get(room) || 0) + 1; parts.set(room, part);
        const data = seal(pack); pack = []; size = 0;
        await table.create({ data: { room, part, game, data } });
      };
      for (const item of list) {
        const id = nameOf(room, item);
        if (sent.has(id)) continue;
        if (Date.now() > deadline) break; // краще гра без частини фото, ніж без гри
        sent.add(id); pack.push(item);
        size += item.reduce((n, x) => n + (Buffer.isBuffer(x) ? x.length : 0), 0);
        if (size > CHUNK) await flush();
      }
      await flush();
    };
    const each = (fn) => Promise.all(rooms.map(async ({ room, handle }) => {
      try { await fn(room, handle); } catch (e) { log.error(`кімната ${room} не переїхала:`, e.message); }
    }));
    await table.deleteMany({ where: { room: { in: rooms.map((r) => r.room) } } });
    await table.createMany({ data: rooms.map(({ room, handle }) => ({ room, part: 0, game: handle.gameId })) });
    await each(async (room, h) => { const p = h.packRoom(room); if (p) await photos(room, h.gameId, p.photos); });
    for (const h of handles) h.freeze();
    await each(async (room, h) => {
      const p = h.packRoom(room);
      if (!p) return void await table.deleteMany({ where: { room } });
      const data = seal(p.room);
      await photos(room, h.gameId, p.photos); // те, що надіслали за останні секунди
      await table.update({ where: { room_part: { room, part: 0 } }, data: { data, ready: true } });
    });
  }
  // budgetMs: скільки часу хостинг дає до примусової зупинки.
  function leave(budgetMs) {
    leaving = leaving || (async () => {
      looking = false; clearTimeout(timer);
      if (busy) await busy;
      const rooms = handles.flatMap((h) => h.codes().map((room) => ({ room, handle: h })));
      const t = Date.now();
      try {
        if (rooms.length) await send(rooms, t + budgetMs * 0.6);
        log.log(`Сервер зупиняється. Кімнат передано новому: ${rooms.length}, ${Date.now() - t} мс`);
      } catch (e) { log.error("переїзд кімнат:", e.message); }
      for (const h of handles) { h.freeze(); h.disconnect(); }
    })();
    return leaving;
  }

  return { start, awaitRoom, leave, stop() { looking = false; clearTimeout(timer); } };
}

module.exports = { createHandoff };
