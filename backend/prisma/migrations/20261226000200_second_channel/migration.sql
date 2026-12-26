-- Другий Telegram-канал: наявні пости лишаються в першому (main).
ALTER TABLE "ChannelPost" ADD COLUMN "channelId" TEXT NOT NULL DEFAULT 'main';
