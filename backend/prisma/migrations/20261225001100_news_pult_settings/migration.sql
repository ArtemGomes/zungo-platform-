-- Новина про виправлення пульта в Telegram: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-pult-settings', 'FIX', 'Пульт у Telegram: налаштування більше не губляться', 'Слова в «Лови мить» і кольори «Стіни вітань» тепер можна міняти з телефона кілька поспіль: зберігається кожна зміна. А після «Гучних перегонів» пульт показує, скільки тривала гонка.', NULL, NULL, t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
