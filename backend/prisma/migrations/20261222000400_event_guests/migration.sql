-- AlterTable
ALTER TABLE "Timing" ADD COLUMN "guestToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Timing_guestToken_key" ON "Timing"("guestToken");

-- CreateTable
CREATE TABLE "EventGuest" (
    "id" TEXT NOT NULL,
    "timingId" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fact" TEXT NOT NULL,
    "photo" BYTEA NOT NULL,
    "photoRev" INTEGER NOT NULL DEFAULT 1,
    "canPick" BOOLEAN NOT NULL DEFAULT true,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventGuest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventGuest_secretHash_key" ON "EventGuest"("secretHash");

-- CreateIndex
CREATE INDEX "EventGuest_timingId_createdAt_idx" ON "EventGuest"("timingId", "createdAt");

-- AddForeignKey
ALTER TABLE "EventGuest" ADD CONSTRAINT "EventGuest_timingId_fkey" FOREIGN KEY ("timingId") REFERENCES "Timing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "QuestionPreset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestionPreset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuestionPreset_userId_idx" ON "QuestionPreset"("userId");

-- AddForeignKey
ALTER TABLE "QuestionPreset" ADD CONSTRAINT "QuestionPreset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
