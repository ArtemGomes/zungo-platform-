-- Новина про відновлення гри після обриву: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-reconnect', 'FIX', 'Гра сама повертається після збою інтернету', 'Якщо в залі на мить зник інтернет, екран гри й телефони гостей самі підключаться знову за кілька секунд. Гості й рахунок лишаються на місці, оновлювати сторінку не треба.', NULL, NULL, t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
