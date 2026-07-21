/**
 * End-to-end test: scrape NVIDIA Workday and save to DB.
 * Run: npx tsx scripts/test-workday-db.ts
 */
import { WorkdayScraper, WORKDAY_BOARDS } from '../lib/scraper/workday-scraper';
import { Deduplicator } from '../lib/scraper/deduplicator';
import { db } from '../lib/db/db';

async function main() {
    const nvidia = WORKDAY_BOARDS.find(b => b.tenant === 'nvidia')!;

    console.log('Scraping NVIDIA Workday...');
    const scraper = new WorkdayScraper();
    const jobs = await scraper.scrapeBoard(nvidia);
    console.log(`Found ${jobs.length} jobs\n`);

    if (jobs.length === 0) {
        console.log('No jobs to save.');
        return;
    }

    jobs.forEach((j, i) => {
        console.log(`[${i + 1}] ${j.title}`);
        console.log(`    ${j.location}`);
        console.log(`    ${j.applyUrl}`);
    });

    console.log('\nSaving to DB via Deduplicator...');
    const dedup = new Deduplicator();
    const newCount = await dedup.processJobs(jobs);
    console.log(`Saved ${newCount} new jobs (${jobs.length - newCount} duplicates skipped)`);

    // Read back from DB to confirm
    const saved = await db.job.findMany({
        where: { source: 'workday' },
        orderBy: { dateFound: 'desc' },
        take: 10,
    });
    console.log(`\nWorkday jobs in DB: ${saved.length}`);
    saved.forEach(j => console.log(`  • ${j.company} — ${j.title} [${j.applyUrl.slice(0, 60)}...]`));

    await db.$disconnect();
}

main().catch(console.error);
