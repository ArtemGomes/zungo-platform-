const localGames = require("./games.json");

function toCatalogGame(game) {
  const config = game.versions?.[0]?.config || {};
  return {
    id: game.slug,
    name: game.name,
    description: game.description || "",
    category: typeof config.category === "string" ? config.category : "Інтерактивна гра",
    color: typeof config.color === "string" ? config.color : "violet",
    symbol: typeof config.symbol === "string" ? config.symbol : "⚑",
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
