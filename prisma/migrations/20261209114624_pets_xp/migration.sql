-- CreateEnum
CREATE TYPE "PetSpecies" AS ENUM ('ALKONG', 'DALKONG', 'KONGKONG');

-- CreateEnum
CREATE TYPE "PetStage" AS ENUM ('EGG', 'BABY', 'ADULT');

-- CreateTable
CREATE TABLE "Pet" (
    "id" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "species" "PetSpecies",
    "stage" "PetStage" NOT NULL DEFAULT 'EGG',
    "name" TEXT,
    "level" INTEGER NOT NULL DEFAULT 1,
    "exp" INTEGER NOT NULL DEFAULT 0,
    "hunger" INTEGER NOT NULL DEFAULT 20,
    "affection" INTEGER NOT NULL DEFAULT 50,
    "statsUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hatchedAt" TIMESTAMP(3),
    "lastHungryPushDate" DATE,

    CONSTRAINT "Pet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PetDailyAction" (
    "coupleId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "feeds" INTEGER NOT NULL DEFAULT 0,
    "pets" INTEGER NOT NULL DEFAULT 0,
    "xpEarned" INTEGER NOT NULL DEFAULT 0,
    "chatXpCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PetDailyAction_pkey" PRIMARY KEY ("coupleId","localDate")
);

-- CreateTable
CREATE TABLE "XpEvent" (
    "id" TEXT NOT NULL,
    "coupleId" TEXT NOT NULL,
    "userId" TEXT,
    "kind" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XpEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoomItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unlockLevel" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "RoomItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoupleRoomItem" (
    "coupleId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "placed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CoupleRoomItem_pkey" PRIMARY KEY ("coupleId","itemId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pet_coupleId_key" ON "Pet"("coupleId");

-- CreateIndex
CREATE INDEX "XpEvent_coupleId_localDate_idx" ON "XpEvent"("coupleId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "XpEvent_coupleId_kind_refId_localDate_key" ON "XpEvent"("coupleId", "kind", "refId", "localDate");

-- AddForeignKey
ALTER TABLE "Pet" ADD CONSTRAINT "Pet_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PetDailyAction" ADD CONSTRAINT "PetDailyAction_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpEvent" ADD CONSTRAINT "XpEvent_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoupleRoomItem" ADD CONSTRAINT "CoupleRoomItem_coupleId_fkey" FOREIGN KEY ("coupleId") REFERENCES "Couple"("id") ON DELETE CASCADE ON UPDATE CASCADE;
