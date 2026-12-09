-- CreateEnum
CREATE TYPE "TopicType" AS ENUM ('SOLO', 'HALF_SPLIT');

-- CreateTable
CREATE TABLE "Topic" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "TopicType" NOT NULL DEFAULT 'SOLO',
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoupleTopic" (
    "id" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "deadlineAt" TIMESTAMP(3) NOT NULL,
    "revealedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoupleTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TopicEntry" (
    "id" TEXT NOT NULL,
    "coupleTopicId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "drawingId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TopicEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Topic_title_key" ON "Topic"("title");

-- CreateIndex
CREATE INDEX "CoupleTopic_coupleId_topicId_idx" ON "CoupleTopic"("coupleId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "CoupleTopic_coupleId_localDate_key" ON "CoupleTopic"("coupleId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "TopicEntry_drawingId_key" ON "TopicEntry"("drawingId");

-- CreateIndex
CREATE UNIQUE INDEX "TopicEntry_coupleTopicId_userId_key" ON "TopicEntry"("coupleTopicId", "userId");

-- AddForeignKey
ALTER TABLE "CoupleTopic" ADD CONSTRAINT "CoupleTopic_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoupleTopic" ADD CONSTRAINT "CoupleTopic_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicEntry" ADD CONSTRAINT "TopicEntry_coupleTopicId_fkey" FOREIGN KEY ("coupleTopicId") REFERENCES "CoupleTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
