-- Новина про нові налаштування «Лови мить»: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-moment-setup', 'FEATURE', '«Лови мить»: гостям досить однієї кнопки', 'Гість сканує QR-код, вмикає камеру однією кнопкою й одразу в грі. А ви в нових простих налаштуваннях обираєте, чи всі грають до кінця, чи останній вибуває.', 'До ігор', '#games', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
