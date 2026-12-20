-- CreateEnum
CREATE TYPE "ImageStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "PhotoLocationSource" AS ENUM ('EXIF', 'ROUTE', 'NONE');

-- AlterEnum
ALTER TYPE "UploadPurpose" ADD VALUE 'DATE_PHOTO';

-- CreateTable
CREATE TABLE "DatePhoto" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "clientAssetId" TEXT NOT NULL,
    "originalKey" TEXT NOT NULL,
    "thumbKey" TEXT,
    "displayKey" TEXT,
    "imageStatus" "ImageStatus" NOT NULL DEFAULT 'PENDING',
    "takenAt" TIMESTAMP(3) NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "locationSource" "PhotoLocationSource" NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DatePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DatePhoto_sessionId_takenAt_idx" ON "DatePhoto"("sessionId", "takenAt");

-- CreateIndex
CREATE UNIQUE INDEX "DatePhoto_uploaderId_clientAssetId_key" ON "DatePhoto"("uploaderId", "clientAssetId");

-- AddForeignKey
ALTER TABLE "DatePhoto" ADD CONSTRAINT "DatePhoto_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DateSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

