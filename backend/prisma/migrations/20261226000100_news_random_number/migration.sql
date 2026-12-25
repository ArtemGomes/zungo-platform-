-- Новина про генератор чисел: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-random-number', 'FEATURE', 'Генератор чисел на великий екран', 'Розігруйте призи й обирайте номери просто на екрані: задайте діапазон, кольори та вигляд, гумові цифри чи автомат із клешнею. Запускати можна з ноутбука або з телефона через Telegram.', 'До помічників', '#helpers', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
