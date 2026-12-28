-- CreateEnum
CREATE TYPE "FinanceEntryKind" AS ENUM ('INCOME', 'EXPENSE');

-- CreateTable
CREATE TABLE "FinanceEntry" (
    "id" TEXT NOT NULL,
    "kind" "FinanceEntryKind" NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amountKop" INTEGER NOT NULL,
    "taxed" BOOLEAN NOT NULL DEFAULT false,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceRate" (
    "id" TEXT NOT NULL,
    "fromDate" DATE NOT NULL,
    "serviceBps" INTEGER NOT NULL,
    "taxBps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinanceEntry_date_idx" ON "FinanceEntry"("date");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceRate_fromDate_key" ON "FinanceRate"("fromDate");

-- Початкові відсотки: 1 % платіжному сервісу, 6 % ФОП. Далі їх змінюють в адмінці.
INSERT INTO "FinanceRate" ("id", "fromDate", "serviceBps", "taxBps") VALUES ('finance-rate-start', '2026-01-01', 100, 600);
