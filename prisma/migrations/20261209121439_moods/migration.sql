-- CreateEnum
CREATE TYPE "Mood" AS ENUM ('GOOD', 'FLUTTER', 'CALM', 'TIRED', 'SAD', 'ANGRY');

-- CreateTable
CREATE TABLE "MoodEntry" (
    "userId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "mood" "Mood" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoodEntry_pkey" PRIMARY KEY ("userId","localDate")
);

-- AddForeignKey
ALTER TABLE "MoodEntry" ADD CONSTRAINT "MoodEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
