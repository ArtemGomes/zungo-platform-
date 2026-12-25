-- CreateTable
CREATE TABLE "GameTransfer" (
    "room" TEXT NOT NULL,
    "part" INTEGER NOT NULL,
    "game" TEXT NOT NULL,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "data" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameTransfer_pkey" PRIMARY KEY ("room","part")
);

