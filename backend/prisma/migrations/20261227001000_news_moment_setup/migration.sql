-- Новина про нові налаштування «Лови мить»: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-moment-setup', 'FEATURE', '«Лови мить»: налаштувати гру стало просто', 'Перед стартом видно всі чотири варіанти гри й коротке пояснення, що робити вам і гостям. Завдання тепер самі йдуть по черзі, вибирати їх щоразу не треба.', 'До ігор', '#games', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
