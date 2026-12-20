-- CreateEnum
CREATE TYPE "DateStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "SummaryStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "DateSession" (
    "id" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "startedById" TEXT NOT NULL,
    "endedById" TEXT,
    "status" "DateStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "localDate" DATE NOT NULL,
    "summaryStatus" "SummaryStatus" NOT NULL DEFAULT 'PENDING',
    "distanceM" INTEGER,
    "durationSec" INTEGER,
    "movingSec" INTEGER,
    "route" JSONB,
    "rawPurgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DateSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DateLocation" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientPointId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION NOT NULL,
    "speed" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DateLocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DateSession_coupleId_localDate_idx" ON "DateSession"("coupleId", "localDate");

-- CreateIndex
CREATE INDEX "DateSession_status_startedAt_idx" ON "DateSession"("status", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DateLocation_clientPointId_key" ON "DateLocation"("clientPointId");

-- CreateIndex
CREATE INDEX "DateLocation_sessionId_userId_recordedAt_idx" ON "DateLocation"("sessionId", "userId", "recordedAt");

-- AddForeignKey
ALTER TABLE "DateSession" ADD CONSTRAINT "DateSession_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DateLocation" ADD CONSTRAINT "DateLocation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DateSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- 커플당 진행 중(ACTIVE) 데이트는 1개
CREATE UNIQUE INDEX "DateSession_one_active_per_couple" ON "DateSession"("coupleId") WHERE "status" = 'ACTIVE';
