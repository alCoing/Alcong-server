-- CreateEnum
CREATE TYPE "UploadPurpose" AS ENUM ('DRAWING', 'DRAWING_MONO', 'STROKES', 'PHOTO', 'PROFILE', 'COUPLE_PHOTO');

-- CreateEnum
CREATE TYPE "DrawingKind" AS ENUM ('FREE', 'TOPIC', 'LOCKSCREEN', 'CHAT');

-- CreateTable
CREATE TABLE "Upload" (
    "key" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "coupleId" TEXT,
    "purpose" "UploadPurpose" NOT NULL,
    "contentType" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attachedAt" TIMESTAMP(3),

    CONSTRAINT "Upload_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Drawing" (
    "id" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "kind" "DrawingKind" NOT NULL,
    "imageKey" TEXT NOT NULL,
    "monoKey" TEXT,
    "strokesKey" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "topicEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Drawing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Upload_attachedAt_createdAt_idx" ON "Upload"("attachedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Upload_coupleId_idx" ON "Upload"("coupleId");

-- CreateIndex
CREATE UNIQUE INDEX "Drawing_topicEntryId_key" ON "Drawing"("topicEntryId");

-- CreateIndex
CREATE INDEX "Drawing_coupleId_kind_createdAt_idx" ON "Drawing"("coupleId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "Drawing_coupleId_authorId_createdAt_idx" ON "Drawing"("coupleId", "authorId", "createdAt");

-- AddForeignKey
ALTER TABLE "Drawing" ADD CONSTRAINT "Drawing_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Drawing" ADD CONSTRAINT "Drawing_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
