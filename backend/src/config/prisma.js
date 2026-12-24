require("dotenv").config();

const { PrismaClient } = require("../generated/prisma");
const { PrismaPg } = require("@prisma/adapter-pg");

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
  // Без цих меж запит чекає базу безкінечно: якщо мережа мовчки обірвала з'єднання, вхід «висить»,
  // доки телефон сам не здасться. З межами завислі з'єднання закриваються, і наступний запит відкриває нові.
  connectionTimeoutMillis: 5_000,
  query_timeout: 10_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
});

const prisma = new PrismaClient({
  adapter,
});

module.exports = prisma;
