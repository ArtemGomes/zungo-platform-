-- Новина про виправлення після перевірки сайту: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-phone-editor', 'FIX', 'Вікторини зручно писати з телефона', 'Сторінка, де ви складаєте питання, тепер уміщається на екран телефона. Ще ми вирівняли кнопки в «Гучних перегонах» і «Лови мить», якщо відкрити гру на телефоні.', NULL, NULL, t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
