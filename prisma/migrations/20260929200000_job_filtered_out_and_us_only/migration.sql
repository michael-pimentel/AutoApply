-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "filteredOut" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "UserFilterPrefs" ADD COLUMN     "usOnly" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "Job_filteredOut_idx" ON "Job"("filteredOut");

-- Data: locationAllow was only ever seeded from code defaults (there is no UI to edit
-- it), and those defaults were regex lists that accepted "Bengaluru, IN" / "Hybrid in
-- London". usOnly now does that job, so clear the stale seeded patterns.
UPDATE "UserFilterPrefs" SET "locationAllow" = '{}';
