-- CreateEnum
CREATE TYPE "AtsProvider" AS ENUM ('GREENHOUSE', 'LEVER', 'ASHBY', 'SMARTRECRUITERS', 'RECRUITEE');

-- CreateEnum
CREATE TYPE "JobReviewStatus" AS ENUM ('NEW', 'SHORTLIST', 'SKIP', 'APPLIED');

-- DropForeignKey
ALTER TABLE "Application" DROP CONSTRAINT "Application_jobId_fkey";

-- DropForeignKey
ALTER TABLE "AutopilotLog" DROP CONSTRAINT "AutopilotLog_jobId_fkey";

-- DropForeignKey
ALTER TABLE "AutopilotLog" DROP CONSTRAINT "AutopilotLog_userId_fkey";

-- DropForeignKey
ALTER TABLE "JobReview" DROP CONSTRAINT "JobReview_userId_fkey";

-- DropForeignKey
ALTER TABLE "TailoredResume" DROP CONSTRAINT "TailoredResume_jobId_fkey";

-- DropForeignKey
ALTER TABLE "TailoredResume" DROP CONSTRAINT "TailoredResume_resumeId_fkey";

-- DropForeignKey
ALTER TABLE "TailoredResume" DROP CONSTRAINT "TailoredResume_userId_fkey";

-- DropIndex
DROP INDEX "Job_company_idx";

-- DropIndex
DROP INDEX "Job_dateFound_idx";

-- DropIndex
DROP INDEX "Job_isActive_idx";

-- DropIndex
DROP INDEX "JobReview_jobId_idx";

-- DropIndex
DROP INDEX "JobReview_userId_idx";

-- DropIndex
DROP INDEX "JobReview_userId_jobId_key";

-- AlterTable
ALTER TABLE "Application" ALTER COLUMN "jobId" DROP NOT NULL;

-- Manual: null out Application.jobId before the old Job rows are wiped below.
-- These 122 rows came from cheerio-scraped Job data that has no mapping to the
-- new Company-backed Job model. The FK to Job was already dropped above, so this
-- is just cleanup ahead of re-adding the (now-optional) FK at the end of this file.
-- Application rows themselves are preserved -- only their job link is cleared.
UPDATE "Application" SET "jobId" = NULL WHERE "jobId" IS NOT NULL;

-- Manual: truncate dead scraped data. Job/JobReview rows came from the deleted
-- cheerio scrapers and cannot be mapped to the new Company/AtsProvider model.
-- Combined into one statement because JobReview.jobId still has a live FK into
-- Job at this point in the script -- Postgres requires co-truncating it here
-- rather than relying on CASCADE.
TRUNCATE TABLE "JobReview", "Job";

-- AlterTable
ALTER TABLE "Job" DROP COLUMN "company",
DROP COLUMN "dateFound",
DROP COLUMN "description",
DROP COLUMN "isActive",
DROP COLUMN "requirementsSummary",
DROP COLUMN "source",
DROP COLUMN "tags",
DROP COLUMN "workplaceType",
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "companyId" TEXT NOT NULL,
ADD COLUMN     "department" TEXT,
ADD COLUMN     "descriptionHtml" TEXT,
ADD COLUMN     "descriptionText" TEXT,
ADD COLUMN     "externalId" TEXT NOT NULL,
ADD COLUMN     "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "lastSeenAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "postedAt" TIMESTAMP(3),
ADD COLUMN     "remote" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "salaryCurrency" TEXT,
ADD COLUMN     "salaryMax" INTEGER,
ADD COLUMN     "salaryMin" INTEGER,
ALTER COLUMN "location" DROP NOT NULL;

-- AlterTable
ALTER TABLE "JobReview" DROP COLUMN "decision",
DROP COLUMN "userId",
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "score" INTEGER,
ADD COLUMN     "scoreReason" TEXT,
ADD COLUMN     "status" "JobReviewStatus" NOT NULL DEFAULT 'NEW',
ALTER COLUMN "reviewedAt" DROP NOT NULL,
ALTER COLUMN "reviewedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "autopilotEnabled",
DROP COLUMN "dailySubmissionLimit",
DROP COLUMN "fitScoreThreshold";

-- DropTable
DROP TABLE "AutopilotLog";

-- DropTable
DROP TABLE "TailoredResume";

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ats" "AtsProvider" NOT NULL,
    "token" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastPolledAt" TIMESTAMP(3),
    "lastOkAt" TIMESTAMP(3),
    "failCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserFilterPrefs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "titleIncludePatterns" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "titleExcludePatterns" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "locationAllow" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "remoteOnly" BOOLEAN NOT NULL DEFAULT false,
    "maxAgeDays" INTEGER NOT NULL DEFAULT 14,
    "excludeSeniorityPatterns" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minSalary" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserFilterPrefs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Company_ats_token_key" ON "Company"("ats", "token");

-- CreateIndex
CREATE UNIQUE INDEX "UserFilterPrefs_userId_key" ON "UserFilterPrefs"("userId");

-- CreateIndex
CREATE INDEX "Job_firstSeenAt_idx" ON "Job"("firstSeenAt");

-- CreateIndex
CREATE INDEX "Job_title_idx" ON "Job"("title");

-- CreateIndex
CREATE UNIQUE INDEX "Job_companyId_externalId_key" ON "Job"("companyId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "JobReview_jobId_key" ON "JobReview"("jobId");

-- CreateIndex
CREATE INDEX "JobReview_status_idx" ON "JobReview"("status");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserFilterPrefs" ADD CONSTRAINT "UserFilterPrefs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;
