-- Новина про сітку ігор на головній: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-home-grid', 'FEATURE', 'Усі ігри одразу на головній', 'Тепер усі ігри видно, щойно ви відкрили сайт, а запустити будь-яку можна одним натисканням. Опис і кроки гри відкриває кнопка «Як грати».', 'До ігор', '#games', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
