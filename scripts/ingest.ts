/**
 * Runs one ingest pass over every active Company and pretty-prints the summary.
 *
 * Usage: npx tsx scripts/ingest.ts
 */
import 'dotenv/config';
import { db } from '../lib/db/db';
import { runDailyIngest } from '../lib/daily';

async function main() {
    const r = await runDailyIngest();
    console.log(`
Done in ${(r.durationMs / 1000).toFixed(0)}s.`);
    if (r.ats?.errors.length) {
        console.log(`
--- ${r.ats.errors.length} board(s) failed ---`);
        for (const e of r.ats.errors.slice(0, 20)) console.log(`  ${e.ats.padEnd(16)} ${e.token.padEnd(30)} ${e.message}`);
    }
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
