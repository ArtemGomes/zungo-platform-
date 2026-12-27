-- «Хто серед нас» більше не використовує селфі: нові анкети зберігаються без фото, а старі фото стираємо.
ALTER TABLE "EventGuest" ALTER COLUMN "photo" DROP NOT NULL;
UPDATE "EventGuest" SET "photo" = NULL WHERE "photo" IS NOT NULL;
