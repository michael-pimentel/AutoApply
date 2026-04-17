/**
 * Local scraper script — runs without Vercel's serverless time limits.
 *
 * Usage:
 *   npx tsx scripts/run-scraper.ts
 *   npx tsx scripts/run-scraper.ts --source simplify
 *   npx tsx scripts/run-scraper.ts --source greenhouse
 *   npx tsx scripts/run-scraper.ts --source lever
 *   npx tsx scripts/run-scraper.ts --source ashby
 */

import 'dotenv/config';
import { JobScheduler } from '../lib/scraper/scheduler';

const sourceIdx = process.argv.indexOf('--source');
const arg = process.argv.find(a => a.startsWith('--source='))?.split('=')[1]
    ?? (sourceIdx !== -1 ? process.argv[sourceIdx + 1] : undefined);

async function main() {
    const scheduler = new JobScheduler();

    if (!arg) {
        console.log('Running full daily scrape (all sources)...\n');
        await scheduler.runDailyScrape();
    } else {
        // Partial runs — import individual scrapers + deduplicator directly
        const { Deduplicator } = await import('../lib/scraper/deduplicator');
        const deduplicator = new Deduplicator();

        switch (arg.toLowerCase()) {
            case 'simplify': {
                const { SimplifyScraper } = await import('../lib/scraper/simplify-scraper');
                const jobs = await new SimplifyScraper().scrape();
                const newCount = await deduplicator.processJobs(jobs);
                console.log(`\nSimplify: ${newCount} new jobs saved (${jobs.length} scraped)`);
                break;
            }
            case 'greenhouse': {
                const { GreenhouseScraper } = await import('../lib/scraper/greenhouse-scraper');
                // Import board list from scheduler indirectly via the scheduler's runDailyScrape
                // We run the scheduler in a mode where only greenhouse runs
                console.log('Run the full scraper or use --source=all to include all sources.');
                console.log('For a targeted greenhouse run, just run without --source flag.');
                break;
            }
            case 'lever': {
                console.log('For a targeted lever run, use without --source flag (runs all boards).');
                break;
            }
            case 'ashby': {
                console.log('For a targeted ashby run, use without --source flag (runs all boards).');
                break;
            }
            default:
                console.error(`Unknown source: ${arg}. Valid options: simplify, greenhouse, lever, ashby`);
                process.exit(1);
        }
    }
}

main()
    .then(() => {
        console.log('\nDone.');
        process.exit(0);
    })
    .catch(err => {
        console.error('\nFatal error:', err);
        process.exit(1);
    });
