-- CreateTable
CREATE TABLE "GameReport" (
    "id" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "room" TEXT NOT NULL DEFAULT '',
    "userId" TEXT,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "full" BOOLEAN NOT NULL DEFAULT true,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "playedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "guests" INTEGER,
    "peak" INTEGER,
    "finished" INTEGER,
    "leftMid" INTEGER,
    "returned" INTEGER,
    "rounds" INTEGER,
    "roundsDone" INTEGER,
    "server" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GameReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GameReport_startedAt_idx" ON "GameReport"("startedAt");

-- CreateIndex
CREATE INDEX "GameReport_userId_startedAt_idx" ON "GameReport"("userId", "startedAt");

-- AddForeignKey
ALTER TABLE "GameReport" ADD CONSTRAINT "GameReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Ігри, зіграні до появи звітів: беремо з журналу те, що там є. Запуск записувався завжди, закриття сторінки ведучого
-- (через 20 секунд після неї) та кількість гравців на фіналі: не для всіх ігор. Решта лишається порожньою.
WITH log AS (
    SELECT "id", "userId", "createdAt", "action", "metadata"->>'game' AS game, "metadata"->>'room' AS room,
           "metadata"->>'demo' = 'true' AS demo,
           CASE WHEN "metadata"->>'players' ~ '^[0-9]{1,6}$' THEN ("metadata"->>'players')::int END AS players
    FROM "AuditLog"
    WHERE "action" IN ('game.room_created', 'game.host_left', 'game.race_finished', 'game.game_finished')
), opened AS (
    SELECT l.*,
           LEAD(l."createdAt") OVER (PARTITION BY l.game, l."userId" ORDER BY l."createdAt") AS next_by_host,
           LEAD(l."createdAt") OVER (PARTITION BY l.game, l.room ORDER BY l."createdAt") AS next_in_room
    FROM log l
    WHERE l."action" = 'game.room_created' AND l.game IS NOT NULL
)
INSERT INTO "GameReport" ("id", "game", "room", "userId", "demo", "full", "startedAt", "endedAt", "guests", "roundsDone", "updatedAt")
SELECT 'log_' || o."id", o.game, COALESCE(o.room, ''), o."userId", COALESCE(o.demo, false), false, o."createdAt",
       (SELECT CASE WHEN COUNT(*) > 0 THEN GREATEST(MAX(h."createdAt") - INTERVAL '20 seconds', o."createdAt") END FROM log h
         WHERE h."action" = 'game.host_left' AND h.game = o.game AND h.room = o.room AND h."createdAt" > o."createdAt"
           AND (o.next_in_room IS NULL OR h."createdAt" < o.next_in_room)),
       f.players, f.rounds, o."createdAt"
FROM opened o
LEFT JOIN LATERAL (
    SELECT MAX(x.players) AS players, NULLIF(COUNT(*), 0)::int AS rounds FROM log x
    WHERE x."action" IN ('game.race_finished', 'game.game_finished') AND x.game = o.game AND x."userId" = o."userId"
      AND x."createdAt" > o."createdAt" AND (o.next_by_host IS NULL OR x."createdAt" < o.next_by_host)
      AND (x.room IS NULL OR o.room IS NULL OR x.room = o.room)
) f ON true;
