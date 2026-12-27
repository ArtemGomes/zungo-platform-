-- Новина про кнопку «Сховати QR»: виходить разом з оновленням, час виходу дорівнює часу розгортання (UTC).
INSERT INTO "SiteNews" ("id", "kind", "title", "text", "linkText", "linkUrl", "publishedAt", "createdAt", "updatedAt")
SELECT 'news-dj-hide-qr', 'FEATURE', 'Екран діджея: QR-код можна сховати', 'Одна кнопка або клавіша Q, і на екрані лишається тільки заставка з вашим логотипом. Коли знову захочете приймати замовлення пісень, так само поверніть код.', 'До сторінки діджея', '#dj', t, t, t
FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS at;
