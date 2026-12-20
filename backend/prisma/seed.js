require("dotenv").config({ quiet: true });

async function seed() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL потрібно налаштувати перед наповненням бази.");
    process.exitCode = 1;
    return;
  }

  const prisma = require("../src/config/prisma");
  const games = require("../src/modules/catalog/games.json");

  try {
    for (const game of games) {
      await prisma.game.upsert({
        where: { slug: game.id },
        update: {},
        create: {
          slug: game.id,
          name: game.name,
          description: game.description,
          versions: {
            create: {
              version: "1.0",
              config: { category: game.category, color: game.color, symbol: game.symbol },
            },
          },
        },
      });
    }
    console.log("Початковий каталог готовий.");
  } catch {
    console.error("Не вдалося наповнити каталог. Перевірте доступність бази та стан міграцій.");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

seed();
