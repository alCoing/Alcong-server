-- CreateEnum
CREATE TYPE "JournalAttachmentKind" AS ENUM ('DRAWING', 'STICKER');

-- CreateTable
CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "title" TEXT,
    "coverPhotoId" TEXT,
    "photoOrder" TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalNote" (
    "entryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JournalNote_pkey" PRIMARY KEY ("entryId","userId")
);

-- CreateTable
CREATE TABLE "JournalAttachment" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "kind" "JournalAttachmentKind" NOT NULL,
    "imageKey" TEXT,
    "sticker" TEXT,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "rotation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scale" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "z" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_sessionId_key" ON "JournalEntry"("sessionId");

-- CreateIndex
CREATE INDEX "JournalEntry_coupleId_localDate_idx" ON "JournalEntry"("coupleId", "localDate");

-- CreateIndex
CREATE INDEX "JournalAttachment_entryId_idx" ON "JournalAttachment"("entryId");

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DateSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalNote" ADD CONSTRAINT "JournalNote_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAttachment" ADD CONSTRAINT "JournalAttachment_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- 이미 끝난 데이트에 빈 수첩 페이지 만들기
INSERT INTO "JournalEntry" ("id", "coupleId", "sessionId", "localDate", "photoOrder")
SELECT gen_random_uuid()::text, "coupleId", "id", "localDate", ARRAY[]::TEXT[]
FROM "DateSession"
WHERE "status" = 'ENDED';
