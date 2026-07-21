import { WebSearchScraper } from './web-search-scraper';
import { GreenhouseScraper } from './greenhouse-scraper';
import { LeverScraper } from './lever-scraper';
import { AshbyScraper } from './ashby-scraper';
import { SimplifyScraper } from './simplify-scraper';
import { WorkdayScraper } from './workday-scraper';
import { Deduplicator } from './deduplicator';

// ─── Greenhouse boards ────────────────────────────────────────────────────────
const GREENHOUSE_BOARDS = [
    // Original
    'airbnb', 'stripe', 'twitch', 'spacex', 'waymo', 'cruise', 'github',
    // Tech / SaaS
    'reddit', 'cloudflare', 'discord', 'dropbox', 'figma', 'notion',
    'asana', 'airtable', 'roblox', 'coinbase', 'robinhood', 'brex',
    'plaid', 'doordash', 'instacart', 'benchling', 'samsara', 'verkada',
    'anduril', 'databricks', 'openai', 'scaleai', 'duolingo', 'toast',
    'canva', 'coupang', 'hudsonrivertrading', 'akuna',
    // Finance / Quant
    'citadel', 'citadelsecurities', 'imc', 'optiver',
].map(slug => `https://boards.greenhouse.io/${slug}`);

// ─── Lever boards ─────────────────────────────────────────────────────────────
const LEVER_BOARDS = [
    // Original
    'netflix', 'atlassian', 'palantir', 'lyft',
    // Additions
    'grammarly', 'postman', 'miro', 'mercury', 'amplitude',
    'loom', 'intercom', 'zapier', 'sourcegraph', 'front',
    'watershed', 'modernhealth', 'hex', 'iter-ai',
    'datadog', 'hashicorp', 'cockroachdb',
].map(slug => `https://jobs.lever.co/${slug}`);

// ─── Ashby boards (startup / AI focused) ─────────────────────────────────────
const ASHBY_BOARDS = [
    'scale-ai', 'rippling', 'retool', 'ramp', 'replit',
    'weights-and-biases', 'cohere', 'dbt-labs', 'vercel', 'linear',
    'supabase', 'arc', 'descript', 'coda', 'modal',
    'hex', 'posthog', 'incident-io', 'prefect', 'metaplane',
    'pika', 'imbue', 'mercor',
];

export class JobScheduler {
    private isRunning = false;

    constructor() {
        // Scheduling is handled by Vercel Cron (vercel.json) in production.
        // In development, trigger scrapes manually via the dashboard or API.
    }

    async runDailyScrape() {
        if (this.isRunning) return;
        this.isRunning = true;
        console.log('=== Daily scrape started ===');

        const deduplicator = new Deduplicator();
        let totalNew = 0;

        try {
            // 1. SimplifyJobs — one fetch, 400-600 jobs
            console.log('\n[1/4] SimplifyJobs...');
            try {
                const jobs = await new SimplifyScraper().scrape();
                const newCount = await deduplicator.processJobs(jobs);
                totalNew += newCount;
                console.log(`  → ${newCount} new jobs saved (${jobs.length} scraped)`);
            } catch (e) {
                console.error('SimplifyJobs scrape failed:', e);
            }

            // 2. Ashby boards
            console.log('\n[2/4] Ashby boards...');
            const ashbyScraper = new AshbyScraper();
            for (const slug of ASHBY_BOARDS) {
                try {
                    const jobs = await ashbyScraper.scrape(slug);
                    const newCount = await deduplicator.processJobs(jobs);
                    totalNew += newCount;
                } catch (e) {
                    console.error(`  Ashby ${slug} failed:`, e);
                }
            }

            // 3. Greenhouse boards
            console.log('\n[3/4] Greenhouse boards...');
            const greenhouseScraper = new GreenhouseScraper();
            for (const url of GREENHOUSE_BOARDS) {
                try {
                    const jobs = await greenhouseScraper.scrape(url);
                    const newCount = await deduplicator.processJobs(jobs);
                    totalNew += newCount;
                    if (jobs.length > 0) {
                        console.log(`  ${url.split('/').pop()}: ${newCount} new`);
                    }
                } catch (e) {
                    console.error(`  ${url} failed:`, e);
                }
            }

            // 4. Lever boards
            console.log('\n[4/5] Lever boards...');
            const leverScraper = new LeverScraper();
            for (const url of LEVER_BOARDS) {
                try {
                    const jobs = await leverScraper.scrape(url);
                    const newCount = await deduplicator.processJobs(jobs);
                    totalNew += newCount;
                    if (jobs.length > 0) {
                        console.log(`  ${url.split('/').pop()}: ${newCount} new`);
                    }
                } catch (e) {
                    console.error(`  ${url} failed:`, e);
                }
            }

            // 5. Workday boards
            console.log('\n[5/5] Workday boards...');
            try {
                const jobs = await new WorkdayScraper().scrapeAll();
                const newCount = await deduplicator.processJobs(jobs);
                totalNew += newCount;
                console.log(`  → ${newCount} new Workday jobs saved (${jobs.length} scraped)`);
            } catch (e) {
                console.error('Workday scrape failed:', e);
            }

            console.log(`\n=== Daily scrape complete: ${totalNew} new jobs added ===`);
        } catch (error) {
            console.error('Daily scrape failed:', error);
        } finally {
            this.isRunning = false;
        }
    }

    async runDiscovery() {
        console.log('Running discovery scrape...');
        const searchScraper = new WebSearchScraper();
        await searchScraper.discoverAndScrape();
    }
}

// Singleton
let scheduler: JobScheduler | null = null;

export function initScheduler() {
    if (!scheduler) {
        scheduler = new JobScheduler();
    }
    return scheduler;
}
