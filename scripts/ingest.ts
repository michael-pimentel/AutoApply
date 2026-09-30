/**
 * Runs one ingest pass over every active Company and pretty-prints the summary.
 *
 * Usage: npx tsx scripts/ingest.ts
 */
import 'dotenv/config';
import { db } from '../lib/db/db';
import { runIngest, getResumeKeywordsForIngest, getTitleFilterForIngest } from '../lib/ingest';

async function main() {
    console.log('Running ingest...\n');
    const resumeKeywords = await getResumeKeywordsForIngest();
    const titleFilter = await getTitleFilterForIngest();
    const summary = await runIngest({ resumeKeywords, titleFilter });

    console.log('=== Ingest summary ===');
    console.log(`Companies polled:       ${summary.companiesPolled}`);
    console.log(`Jobs new:               ${summary.jobsNew}`);
    console.log(`Jobs updated:           ${summary.jobsUpdated}`);
    console.log(`Jobs closed:            ${summary.jobsClosed}`);
    console.log(`Jobs skipped (no match):${summary.jobsSkipped}`);
    console.log(`Jobs hidden (no match): ${summary.jobsFilteredOut}`);
    console.log(`Companies failed:       ${summary.companiesFailed}`);
    console.log(`Companies deactivated:  ${summary.companiesDeactivated}`);

    if (summary.errors.length > 0) {
        console.log('\n--- Errors ---');
        for (const e of summary.errors) {
            console.log(`  ${e.ats.padEnd(16)} ${e.token.padEnd(30)} ${e.message}`);
        }
    }
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
