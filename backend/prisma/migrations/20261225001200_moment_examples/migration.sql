-- «Лови мить», режим «Повтори фото»: фото-приклади ведучого.
CREATE TABLE "MomentExample" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pos" INTEGER NOT NULL DEFAULT 0,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MomentExample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MomentExample_userId_pos_idx" ON "MomentExample"("userId", "pos");

-- AddForeignKey
ALTER TABLE "MomentExample" ADD CONSTRAINT "MomentExample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
