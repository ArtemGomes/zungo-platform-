-- AlterTable
ALTER TABLE "TelegramChannel" ADD COLUMN "seedVersion" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ChannelPost" ADD COLUMN "buttons" JSONB NOT NULL DEFAULT '[]';
