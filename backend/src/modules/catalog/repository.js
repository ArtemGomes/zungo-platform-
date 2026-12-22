const localGames = require("./games.json");

// Запасна палітра для гри, якої ще немає ні в config БД, ні в games.json
// (наприклад, щойно додану гру ще не прогнали через scripts/compute-game-palettes.js).
const FALLBACK_PALETTE = { bg: "#2E2A55", deep: "#131129", ac: "#9FD6FF", ink: "#14122A" };

function isPalette(value) {
  return value && typeof value === "object" && ["bg", "deep", "ac", "ink"].every((k) => typeof value[k] === "string");
}

function toCatalogGame(game) {
  const config = game.versions?.[0]?.config || {};
  const localMatch = localGames.find((g) => g.id === game.slug);
  const palette = isPalette(config.palette) ? config.palette : isPalette(localMatch?.palette) ? localMatch.palette : FALLBACK_PALETTE;
  return {
    id: game.slug,
    name: game.name,
    description: game.description || "",
    category: typeof config.category === "string" ? config.category : "Інтерактивна гра",
    color: typeof config.color === "string" ? config.color : "violet",
    symbol: typeof config.symbol === "string" ? config.symbol : "⚑",
    palette,
  };
}

async function listCatalogGames() {
  if (!process.env.DATABASE_URL) {
    return { games: localGames, source: "local" };
  }

  const prisma = require("../../config/prisma");
  const games = await prisma.game.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    include: {
      versions: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { config: true },
      },
    },
  });

  return { games: games.map(toCatalogGame), source: "postgresql" };
}

module.exports = { listCatalogGames, toCatalogGame };
