/**
 * Quick smoke-test for the Workday scraper.
 * Run: npx tsx scripts/test-workday.ts
 */
import { WorkdayScraper, WORKDAY_BOARDS } from '../lib/scraper/workday-scraper';

async function main() {
    const scraper = new WorkdayScraper();

    // Test each board individually so we can see which ones respond
    for (const board of WORKDAY_BOARDS) {
        process.stdout.write(`Testing ${board.displayName} (${board.tenant}.wd${board.version}.myworkdayjobs.com/${board.careerSite})... `);
        try {
            const jobs = await scraper.scrapeBoard(board);
            console.log(`✓ ${jobs.length} intern jobs found`);
            if (jobs.length > 0) {
                const sample = jobs[0];
                console.log(`    Sample: "${sample.title}" | ${sample.location}`);
                console.log(`    URL: ${sample.applyUrl}`);
            }
        } catch (e) {
            console.log(`✗ FAILED: ${e instanceof Error ? e.message : String(e)}`);
        }
    }
}

main().catch(console.error);
