-- CreateTable
CREATE TABLE "Timing" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT '',
    "venue" TEXT NOT NULL DEFAULT '',
    "guests" TEXT NOT NULL DEFAULT '',
    "style" TEXT NOT NULL DEFAULT '',
    "teamNote" TEXT NOT NULL DEFAULT '',
    "myNote" TEXT NOT NULL DEFAULT '',
    "days" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "clientToken" TEXT NOT NULL,
    "djToken" TEXT NOT NULL,
    "editToken" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Timing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Timing_clientToken_key" ON "Timing"("clientToken");

-- CreateIndex
CREATE UNIQUE INDEX "Timing_djToken_key" ON "Timing"("djToken");

-- CreateIndex
CREATE UNIQUE INDEX "Timing_editToken_key" ON "Timing"("editToken");

-- CreateIndex
CREATE INDEX "Timing_userId_date_idx" ON "Timing"("userId", "date");

-- AddForeignKey
ALTER TABLE "Timing" ADD CONSTRAINT "Timing_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
