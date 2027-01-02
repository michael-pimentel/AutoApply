-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AtsProvider" ADD VALUE 'FEED';
ALTER TYPE "AtsProvider" ADD VALUE 'WORKDAY';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "answersLog" TEXT,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastAttemptAt" TIMESTAMP(3),
ADD COLUMN     "method" TEXT,
ADD COLUMN     "needsInput" TEXT,
ADD COLUMN     "screenshotPath" TEXT;

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "applyAts" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "isLocal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'ats';

-- AlterTable
ALTER TABLE "UserFilterPrefs" ADD COLUMN     "autoAcknowledgePrivacy" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dailyQueueSize" INTEGER NOT NULL DEFAULT 75,
ADD COLUMN     "includeInternships" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "reviewBeforeSubmit" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Job_isLocal_idx" ON "Job"("isLocal");
