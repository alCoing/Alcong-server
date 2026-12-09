-- CreateTable
CREATE TABLE "CanvasSession" (
    "id" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "drawingId" TEXT,

    CONSTRAINT "CanvasSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanvasStroke" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "sessionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "undone" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CanvasStroke_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CanvasSession_coupleId_idx" ON "CanvasSession"("coupleId");

-- CreateIndex
CREATE UNIQUE INDEX "CanvasStroke_seq_key" ON "CanvasStroke"("seq");

-- CreateIndex
CREATE INDEX "CanvasStroke_sessionId_seq_idx" ON "CanvasStroke"("sessionId", "seq");

-- AddForeignKey
ALTER TABLE "CanvasSession" ADD CONSTRAINT "CanvasSession_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasStroke" ADD CONSTRAINT "CanvasStroke_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CanvasSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 커플당 진행 중 세션 최대 1개
CREATE UNIQUE INDEX "CanvasSession_coupleId_active_key" ON "CanvasSession"("coupleId") WHERE "active";
