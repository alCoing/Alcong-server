-- 개편으로 빠진 업로드 용도의 기록은 enum 변경 전에 지운다
DELETE FROM "Upload" WHERE "purpose" IN ('DRAWING_MONO', 'STROKES');

-- AlterEnum
BEGIN;
CREATE TYPE "UploadPurpose_new" AS ENUM ('DRAWING', 'PHOTO', 'PROFILE', 'COUPLE_PHOTO');
ALTER TABLE "Upload" ALTER COLUMN "purpose" TYPE "UploadPurpose_new" USING ("purpose"::text::"UploadPurpose_new");
ALTER TYPE "UploadPurpose" RENAME TO "UploadPurpose_old";
ALTER TYPE "UploadPurpose_new" RENAME TO "UploadPurpose";
DROP TYPE "public"."UploadPurpose_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "CanvasSession" DROP CONSTRAINT "CanvasSession_coupleId_fkey";

-- DropForeignKey
ALTER TABLE "CanvasStroke" DROP CONSTRAINT "CanvasStroke_sessionId_fkey";

-- DropForeignKey
ALTER TABLE "CoupleRoomItem" DROP CONSTRAINT "CoupleRoomItem_coupleId_fkey";

-- DropForeignKey
ALTER TABLE "CoupleTopic" DROP CONSTRAINT "CoupleTopic_coupleId_fkey";

-- DropForeignKey
ALTER TABLE "CoupleTopic" DROP CONSTRAINT "CoupleTopic_topicId_fkey";

-- DropForeignKey
ALTER TABLE "Drawing" DROP CONSTRAINT "Drawing_authorId_fkey";

-- DropForeignKey
ALTER TABLE "Drawing" DROP CONSTRAINT "Drawing_coupleId_fkey";

-- DropForeignKey
ALTER TABLE "Pet" DROP CONSTRAINT "Pet_coupleId_fkey";

-- DropForeignKey
ALTER TABLE "PetDailyAction" DROP CONSTRAINT "PetDailyAction_coupleId_fkey";

-- DropForeignKey
ALTER TABLE "TopicEntry" DROP CONSTRAINT "TopicEntry_coupleTopicId_fkey";

-- DropForeignKey
ALTER TABLE "XpEvent" DROP CONSTRAINT "XpEvent_coupleId_fkey";

-- AlterTable
ALTER TABLE "Couple" DROP COLUMN "lastStreakDate",
DROP COLUMN "streak";

-- AlterTable
ALTER TABLE "Message" DROP COLUMN "drawingId";

-- AlterTable
ALTER TABLE "NotificationPref" DROP COLUMN "drawing",
DROP COLUMN "partnerDrawing",
DROP COLUMN "pet",
DROP COLUMN "topic",
ADD COLUMN     "date" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "journal" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "topicAlarmTime";

-- DropTable
DROP TABLE "CanvasSession";

-- DropTable
DROP TABLE "CanvasStroke";

-- DropTable
DROP TABLE "CoupleRoomItem";

-- DropTable
DROP TABLE "CoupleTopic";

-- DropTable
DROP TABLE "Drawing";

-- DropTable
DROP TABLE "Pet";

-- DropTable
DROP TABLE "PetDailyAction";

-- DropTable
DROP TABLE "RoomItem";

-- DropTable
DROP TABLE "Topic";

-- DropTable
DROP TABLE "TopicEntry";

-- DropTable
DROP TABLE "XpEvent";

-- DropEnum
DROP TYPE "DrawingKind";

-- DropEnum
DROP TYPE "PetSpecies";

-- DropEnum
DROP TYPE "PetStage";

-- DropEnum
DROP TYPE "TopicType";

