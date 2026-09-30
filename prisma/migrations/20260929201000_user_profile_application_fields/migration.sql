-- AlterTable
ALTER TABLE "UserProfile"
ADD COLUMN     "city" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "currentCompany" TEXT,
ADD COLUMN     "currentTitle" TEXT,
ADD COLUMN     "degree" TEXT,
ADD COLUMN     "desiredSalary" TEXT,
ADD COLUMN     "disabilityStatus" TEXT NOT NULL DEFAULT 'Decline to self-identify',
ADD COLUMN     "earliestStartDate" DATE,
ADD COLUMN     "educationStartMonth" TEXT,
ADD COLUMN     "educationStartYear" TEXT,
ADD COLUMN     "experienceSummary" TEXT,
ADD COLUMN     "gender" TEXT NOT NULL DEFAULT 'Decline to self-identify',
ADD COLUMN     "hispanicLatino" TEXT NOT NULL DEFAULT 'Decline to self-identify',
ADD COLUMN     "internshipTerm" TEXT,
ADD COLUMN     "otherUrl" TEXT,
ADD COLUMN     "over18" TEXT,
ADD COLUMN     "phoneCountryCode" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "preferredName" TEXT,
ADD COLUMN     "primaryRole" TEXT,
ADD COLUMN     "pronouns" TEXT,
ADD COLUMN     "race" TEXT NOT NULL DEFAULT 'Decline to self-identify',
ADD COLUMN     "referralSource" TEXT,
ADD COLUMN     "securityClearance" TEXT,
ADD COLUMN     "state" TEXT,
ADD COLUMN     "topSkills" TEXT,
ADD COLUMN     "twitterUrl" TEXT,
ADD COLUMN     "veteranStatus" TEXT NOT NULL DEFAULT 'Decline to self-identify',
ADD COLUMN     "willingToRelocate" TEXT,
ADD COLUMN     "workModePreference" TEXT,
ADD COLUMN     "yearsOfExperience" TEXT;


-- Data: promote the applicationData JSON blob ({primaryRole, topSkills,
-- experienceSummary}) to real columns before dropping it. Invalid JSON aborts the
-- migration instead of silently discarding what was stored.
DO $$
DECLARE
    r RECORD;
    j JSONB;
BEGIN
    FOR r IN SELECT "id", "applicationData" FROM "UserProfile" WHERE "applicationData" IS NOT NULL AND btrim("applicationData") <> '' LOOP
        BEGIN
            j := r."applicationData"::jsonb;
        EXCEPTION WHEN others THEN
            RAISE EXCEPTION 'UserProfile %: applicationData is not valid JSON; fix or clear it, then re-run', r."id";
        END;
        UPDATE "UserProfile" SET
            "primaryRole"       = NULLIF(btrim(j->>'primaryRole'), ''),
            "topSkills"         = NULLIF(btrim(j->>'topSkills'), ''),
            "experienceSummary" = NULLIF(btrim(j->>'experienceSummary'), '')
        WHERE "id" = r."id";
    END LOOP;
END $$;

ALTER TABLE "UserProfile" DROP COLUMN "applicationData";
