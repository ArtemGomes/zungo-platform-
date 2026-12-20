// Статистика для адмін-сторінки. Без трекерів і cookie: лише те, що вже є в базі
// (реєстрації, демо, підписки) та записи журналу про запуски ігор.
const DAY = 24 * 60 * 60 * 1000;
const ACTIONS = ["game.room_created", "game.race_finished", "game.game_finished", "access.demo_started", "admin.grant"];

const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

async function collectStats(prisma, now = new Date(), days = 30) {
  const since = new Date(now.getTime() - (days - 1) * DAY);
  since.setUTCHours(0, 0, 0, 0);
  const [totalUsers, verifiedUsers, users, logs, activeSubs] = await Promise.all([
    prisma.user.count({}),
    prisma.user.count({ where: { emailVerifiedAt: { not: null } } }),
    prisma.user.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, emailVerifiedAt: true } }),
    prisma.auditLog.findMany({ where: { action: { in: ACTIONS }, createdAt: { gte: since } }, select: { action: true, createdAt: true, userId: true, metadata: true } }),
    prisma.subscription.findMany({ where: { status: "ACTIVE" }, select: { userId: true, startsAt: true, endsAt: true } }),
  ]);

  const daily = new Map();
  for (let i = 0; i < days; i++) {
    const key = dayKey(new Date(since.getTime() + i * DAY));
    daily.set(key, { date: key, signups: 0, launches: 0, demos: 0, races: 0 });
  }
  const bump = (date, field) => { const row = daily.get(dayKey(date)); if (row) row[field]++; };

  users.forEach((u) => bump(u.createdAt, "signups"));
  const hosts = new Set();
  let launchesFull = 0, launchesDemo = 0, races = 0, players = 0, grants = 0, demoStarts = 0;
  for (const l of logs) {
    if (l.action === "game.room_created") {
      bump(l.createdAt, "launches");
      if (l.metadata?.demo) launchesDemo++; else launchesFull++;
      if (l.userId) hosts.add(l.userId);
    } else if (l.action === "game.race_finished" || l.action === "game.game_finished") {
      bump(l.createdAt, "races"); races++; players += Number(l.metadata?.players) || 0;
    } else if (l.action === "access.demo_started") {
      bump(l.createdAt, "demos"); demoStarts++;
    } else if (l.action === "admin.grant") grants++;
  }

  const activeNow = new Set(activeSubs.filter((s) => s.endsAt && s.endsAt > now && (!s.startsAt || s.startsAt <= now)).map((s) => s.userId));
  return {
    days,
    totals: { users: totalUsers, verified: verifiedUsers, activeAccess: activeNow.size },
    funnel: {
      signups: users.length,
      verified: users.filter((u) => u.emailVerifiedAt).length,
      demos: demoStarts,
      grants,
      hosts: hosts.size,
    },
    games: { launchesFull, launchesDemo, races, avgPlayers: races ? Math.round((players / races) * 10) / 10 : 0 },
    daily: [...daily.values()],
  };
}

module.exports = { collectStats };
