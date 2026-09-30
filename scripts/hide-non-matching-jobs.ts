/**
 * One-time catch-up: applies the current title filter to every job already in the
 * database by setting Job.filteredOut -- true for jobs that don't match, false for jobs
 * that do. Nothing is deleted; reviews, LLM scores, and applications are untouched.
 * Ongoing scans (lib/ingest.ts) keep the flag in sync as they run; this script just
 * syncs the existing backlog now instead of waiting for a full re-scan.
 *
 * Usage: npx tsx scripts/hide-non-matching-jobs.ts [--dry-run]
 */
import 'dotenv/config';
import { db } from '../lib/db/db';
import { titleMatchesFilter } from '../lib/filter/stage1';
import { getTitleFilterForIngest } from '../lib/ingest';

const CHUNK = 500;

async function setFlag(ids: string[], filteredOut: boolean): Promise<number> {
    let count = 0;
    for (let i = 0; i < ids.length; i += CHUNK) {
        const result = await db.job.updateMany({ where: { id: { in: ids.slice(i, i + CHUNK) } }, data: { filteredOut } });
        count += result.count;
    }
    return count;
}

async function main() {
    const dryRun = process.argv.includes('--dry-run');
    const titleFilter = await getTitleFilterForIngest();

    const jobs = await db.job.findMany({ select: { id: true, title: true, filteredOut: true } });
    console.log(`Checking ${jobs.length} job(s) against the current title filter...`);

    const toHide = jobs.filter(j => !j.filteredOut && !titleMatchesFilter(j.title, titleFilter)).map(j => j.id);
    const toUnhide = jobs.filter(j => j.filteredOut && titleMatchesFilter(j.title, titleFilter)).map(j => j.id);

    console.log(`To hide:   ${toHide.length}`);
    console.log(`To unhide: ${toUnhide.length}`);
    if (dryRun) {
        console.log('Dry run -- no changes written.');
        return;
    }

    console.log(`Hidden:   ${await setFlag(toHide, true)}`);
    console.log(`Unhidden: ${await setFlag(toUnhide, false)}`);
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
