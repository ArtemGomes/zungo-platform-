-- Новина про чіткіше фото в «Ялинці гостей»: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-photo-tree-quality', 'FEATURE', '«Ялинка гостей»: фото стали чіткішими', 'Коли нове селфі зʼявляється великим на екрані, обличчя гостя тепер видно чітко, без розмиття.', 'До ігор', '#games', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
