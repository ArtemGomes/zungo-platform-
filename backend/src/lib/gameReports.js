// Звіти про проведені ігри (таблиця GameReport): журнал усіх ігор платформи для адміністратора.
// Рядок з'являється, щойно відкрито гру, оновлюється раз на хвилину, поки в ній є гості, і востаннє, коли її закрито.
// Якщо сервер раптово впаде, у базі лишиться стан щонайбільше хвилинної давності.
const { GAME_NAMES } = require("./gameNames");

const SAVE_MS = 60 * 1000;
const PAGE = 50;

function createGameReports({ prisma, monitor, log = console }) {
  const queue = new Map(); // id -> найсвіжіший рядок, ще не записаний
  let flushing = null, hub = null, timer = null, unwatch = null;

  function save(row) { queue.set(row.id, row); return flush(); }
  function flush() {
    flushing = flushing || (async () => {
      try {
        for (const row of queue.values()) {
          const { id, ...data } = row;
          await prisma.gameReport.upsert({ where: { id }, create: row, update: data });
          if (queue.get(id) === row) queue.delete(id);
        }
      } catch (e) { log.error("звіт про гру не записано, спробуємо ще:", e.message); } finally { flushing = null; }
    })();
    return flushing;
  }
  function tick() {
    const busy = hub.openReports().filter((r) => r.on > 0);
    for (const { row } of busy) queue.set(row.id, row);
    if (busy.length) monitor.pingDb().catch(() => {}); // щоб у звіті була і швидкість бази
    if (queue.size) flush();
  }

  return {
    save, flush,
    start(gameHub) {
      hub = gameHub;
      unwatch = monitor.onSample((s, stepSec) => hub.sampleReports(s, stepSec));
      timer = setInterval(tick, SAVE_MS); timer.unref();
    },
    stop() { clearInterval(timer); if (unwatch) unwatch(); },
  };
}

// Сторінка журналу: найновіші спочатку. live — ігри, відкриті просто зараз (їхні цифри беремо з пам'яті, а не з бази).
async function listReports(prisma, { before, game, q, guests } = {}, live = []) {
  const and = [];
  if (game) and.push({ game });
  if (guests) and.push({ guests: { gt: 0 } });
  if (q) and.push({ user: { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } });
  const rows = await prisma.gameReport.findMany({ where: { AND: and }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take: PAGE + 1, ...(before && { cursor: { id: before }, skip: 1 }), include: { user: { select: { email: true, name: true } } } });
  const open = new Map(live.map((l) => [l.row.id, l]));
  return {
    more: rows.length > PAGE,
    games: rows.slice(0, PAGE).map((r) => {
      const now = open.get(r.id), v = now ? { ...r, ...now.row } : r;
      return {
        id: r.id, game: r.game, name: GAME_NAMES[r.game] || r.game, room: r.room, demo: r.demo, full: r.full, host: r.user,
        live: Boolean(now), online: now ? now.on : 0,
        // Гру не закрито як слід (сервер зупинився раптово): кінцем вважаємо останній запис.
        cut: r.full && !now && !r.endedAt,
        startedAt: v.startedAt, playedAt: v.playedAt, endedAt: now ? null : r.endedAt || (r.full ? r.updatedAt : null),
        guests: v.guests, peak: v.peak, finished: v.finished, leftMid: v.leftMid, returned: v.returned, rounds: v.rounds, roundsDone: v.roundsDone, server: v.server,
      };
    }),
  };
}

module.exports = { createGameReports, listReports };
