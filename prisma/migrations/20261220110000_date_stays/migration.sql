-- CreateTable
CREATE TABLE "DateStay" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "arrivedAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3) NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "placeName" TEXT,
    "address" TEXT,
    "nameEdited" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "DateStay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DateStay_sessionId_seq_key" ON "DateStay"("sessionId", "seq");

-- AddForeignKey
ALTER TABLE "DateStay" ADD CONSTRAINT "DateStay_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DateSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

