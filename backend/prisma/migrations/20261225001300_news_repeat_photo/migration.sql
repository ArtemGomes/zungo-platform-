-- Новина про режим «Повтори фото»: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-repeat-photo', 'FEATURE', '«Лови мить»: новий режим «Повтори фото»', 'Додайте свої фото, і гості повторюватимуть їх усією компанією. На екрані видно приклад і фото гостей поруч, а найкраще обираєте ви. Вести гру можна й з пульта в Telegram.', 'До ігор', '#games', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
