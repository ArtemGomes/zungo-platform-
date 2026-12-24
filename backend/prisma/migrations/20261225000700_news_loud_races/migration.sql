-- Новина про довшу гру «Гучні перегони»: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-loud-races-longer', 'FEATURE', '«Гучні перегони» тривають довше', 'Мікрофон став менш чутливим, а траса довшою: тепер до фінішу треба справді покричати. Гості встигають розігрітися, а зал повболівати.', 'До ігор', '#games', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
