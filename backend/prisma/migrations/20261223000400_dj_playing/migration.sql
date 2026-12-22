-- AlterTable
ALTER TABLE "DjPage" ADD COLUMN "playing" JSONB;

-- AlterTable
ALTER TABLE "SongRequest" ADD COLUMN "closedAt" TIMESTAMP(3);
