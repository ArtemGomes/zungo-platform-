-- CreateTable
CREATE TABLE "TelegramChannel" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "chatId" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "username" TEXT NOT NULL DEFAULT '',
    "navText" TEXT NOT NULL,
    "nav" JSONB NOT NULL,
    "navMessageId" INTEGER,
    "navSig" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TelegramChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelPost" (
    "id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "image" TEXT NOT NULL DEFAULT '',
    "photo" BYTEA,
    "position" INTEGER NOT NULL DEFAULT 0,
    "messageId" INTEGER,
    "publishedSig" TEXT NOT NULL DEFAULT '',
    "publishedImage" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelPost_pkey" PRIMARY KEY ("id")
);
