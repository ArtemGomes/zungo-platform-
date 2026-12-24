-- CreateEnum
CREATE TYPE "NewsKind" AS ENUM ('GAME', 'FEATURE', 'FIX', 'IMPORTANT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "newsSeenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SiteNews" (
    "id" TEXT NOT NULL,
    "kind" "NewsKind" NOT NULL DEFAULT 'FEATURE',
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

-- Перші новини: оновлення 23 грудня 2026 з часом їх виходу (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "image", "publishedAt", "createdAt", "updatedAt") VALUES
    ('news-remote', 'FEATURE', 'Керуйте іграми з телефона', 'У нашому Telegram-боті зʼявився пульт. Запустіть гру на ноутбуці й ведіть її з будь-якого місця зали.', 'Підключити пульт', '#cabinet?tab=telegram', '/news/pult.webp', '2026-12-23 05:16:25', '2026-12-23 05:16:25', '2026-12-23 05:16:25'),
    ('news-songs', 'FEATURE', 'Діджею: замовлення пісень у телефоні', 'Черга гостей, присвяти, відгуки й заявки тепер є в пульті. Про нові пісні бот напише сам.', NULL, NULL, NULL, '2026-12-23 05:41:45', '2026-12-23 05:41:45', '2026-12-23 05:41:45'),
    ('news-forms', 'FEATURE', 'Діджею: анкети замовників у телефоні', 'Читайте побажання до свята, бачте зміни й надсилайте замовнику нову анкету просто з Telegram.', NULL, NULL, NULL, '2026-12-23 05:56:08', '2026-12-23 05:56:08', '2026-12-23 05:56:08'),
    ('news-pay', 'FEATURE', 'Оплата карткою на сайті', 'Оберіть тариф, оплатіть, і доступ відкриється сам. Автоматичних списань немає.', 'Переглянути тарифи', '#tariffs', NULL, '2026-12-23 14:41:36', '2026-12-23 14:41:36', '2026-12-23 14:41:36'),
    ('news-name', 'IMPORTANT', 'Тепер ми Event Space', 'Змінилася назва, а ваш акаунт, ігри й адреса сайту лишилися ті самі.', NULL, NULL, NULL, '2026-12-23 15:42:08', '2026-12-23 15:42:08', '2026-12-23 15:42:08'),
    ('news-access', 'FEATURE', 'Видно, скільки лишилося підписки', 'Залишок показує пульт у Telegram, а бот заздалегідь нагадає, що строк закінчується.', NULL, NULL, NULL, '2026-12-23 16:07:38', '2026-12-23 16:07:38', '2026-12-23 16:07:38'),
    ('news-devices', 'IMPORTANT', 'Два пристрої на акаунт', 'Увійти можна на двох пристроях одночасно, а вести ігри з одного компʼютера. Гру можна перенести на інший компʼютер разом із гостями.', NULL, NULL, NULL, '2026-12-23 16:17:11', '2026-12-23 16:17:11', '2026-12-23 16:17:11'),
    ('news-promo', 'FEATURE', 'Промокоди', 'Маєте код? Введіть його в кабінеті, під час реєстрації або оплати й отримайте доступ чи знижку.', 'Ввести промокод', '#cabinet', NULL, '2026-12-23 17:58:33', '2026-12-23 17:58:33', '2026-12-23 17:58:33'),
    ('news-tree', 'FIX', '«Ялинка гостей»: камера не чорніє', 'Гість спокійно робить селфі, навіть коли на ялинку саме потрапляє чуже фото.', NULL, NULL, NULL, '2026-12-23 18:03:47', '2026-12-23 18:03:47', '2026-12-23 18:03:47');
