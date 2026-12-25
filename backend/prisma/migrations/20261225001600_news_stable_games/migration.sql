-- Новина про стабільність: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-stable-games', 'FEATURE', 'Ігри стали стабільнішими', 'Вікторини, перегони та інші ігри працюють плавно, навіть коли одночасно грають тисячі гостей. А якщо ми оновимо сайт просто під час вашого свята, гра продовжиться з того самого місця.', 'До ігор', '#games', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
