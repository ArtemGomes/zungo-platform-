-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "isPublic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publishedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Quiz_isPublic_publishedAt_idx" ON "Quiz"("isPublic", "publishedAt");
