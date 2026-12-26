-- Посилання-запрошення в закритий канал: його створює бот.
ALTER TABLE "TelegramChannel" ADD COLUMN "inviteUrl" TEXT NOT NULL DEFAULT '';
