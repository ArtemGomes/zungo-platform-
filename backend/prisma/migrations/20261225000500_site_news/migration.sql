-- AlterTable
ALTER TABLE "User" ADD COLUMN "newsSeenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SiteNews" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "linkText" TEXT,
    "linkUrl" TEXT,
    "image" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteNews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteNews_publishedAt_idx" ON "SiteNews"("publishedAt");

-- Перша новина: пульт у Telegram.
INSERT INTO "SiteNews" ("id", "title", "text", "linkText", "linkUrl", "image", "publishedAt", "updatedAt") VALUES (
    'news-telegram-remote',
    'Керуйте іграми з телефона',
    'У нашому Telegram-боті зʼявився пульт. Запустіть гру на ноутбуці й ведіть її з будь-якого місця зали. Для діджеїв там само замовлення пісень та анкети замовників.',
    'Підключити пульт',
    '#cabinet?tab=telegram',
    '/news/pult.webp',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
);
