-- CreateTable
CREATE TABLE "DjForm" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT '',
    "names" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL DEFAULT '',
    "data" JSONB NOT NULL,
    "changes" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "notifyAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DjForm_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DjForm_code_key" ON "DjForm"("code");

-- CreateIndex
CREATE INDEX "DjForm_pageId_date_idx" ON "DjForm"("pageId", "date");

-- CreateIndex
CREATE INDEX "DjForm_notifyAt_idx" ON "DjForm"("notifyAt");

-- AddForeignKey
ALTER TABLE "DjForm" ADD CONSTRAINT "DjForm_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "DjPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
