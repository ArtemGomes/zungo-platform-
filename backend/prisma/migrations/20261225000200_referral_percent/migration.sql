-- Відсоток партнера з покупок запрошених людей і записи про виплати. Суми в копійках.
ALTER TABLE "ReferralLink" ADD COLUMN "percent" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "commissionKop" INTEGER;

-- CreateTable
CREATE TABLE "ReferralPayout" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "amountKop" INTEGER NOT NULL,
    "planKind" "PlanInterval",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReferralPayout_linkId_createdAt_idx" ON "ReferralPayout"("linkId", "createdAt");

-- AddForeignKey
ALTER TABLE "ReferralPayout" ADD CONSTRAINT "ReferralPayout_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "ReferralLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
