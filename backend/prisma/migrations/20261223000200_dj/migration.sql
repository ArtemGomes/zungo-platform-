-- CreateTable
CREATE TABLE "DjPage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "telegram" TEXT NOT NULL DEFAULT '',
    "instagram" TEXT NOT NULL DEFAULT '',
    "tipUrl" TEXT NOT NULL DEFAULT '',
    "ban" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "eveningAt" TIMESTAMP(3),
    "eventTitle" TEXT NOT NULL DEFAULT '',
    "shown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DjPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SongRequest" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL DEFAULT '',
    "cover" TEXT NOT NULL DEFAULT '',
    "by" TEXT NOT NULL,
    "dedication" TEXT NOT NULL DEFAULT '',
    "votes" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'new',
    "guest" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SongRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SongVote" (
    "requestId" TEXT NOT NULL,
    "guest" TEXT NOT NULL,

    CONSTRAINT "SongVote_pkey" PRIMARY KEY ("requestId","guest")
);

-- CreateTable
CREATE TABLE "DjFeedback" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "stars" INTEGER,
    "phone" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DjFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DjPage_userId_key" ON "DjPage"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DjPage_code_key" ON "DjPage"("code");

-- CreateIndex
CREATE INDEX "SongRequest_pageId_status_idx" ON "SongRequest"("pageId", "status");

-- CreateIndex
CREATE INDEX "DjFeedback_pageId_createdAt_idx" ON "DjFeedback"("pageId", "createdAt");

-- AddForeignKey
ALTER TABLE "DjPage" ADD CONSTRAINT "DjPage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SongRequest" ADD CONSTRAINT "SongRequest_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "DjPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SongVote" ADD CONSTRAINT "SongVote_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "SongRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DjFeedback" ADD CONSTRAINT "DjFeedback_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "DjPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
