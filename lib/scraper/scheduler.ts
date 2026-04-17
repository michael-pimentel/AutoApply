import { GreenhouseScraper } from './greenhouse-scraper';
import { LeverScraper } from './lever-scraper';
import { AshbyScraper } from './ashby-scraper';
import { SimplifyScraper } from './simplify-scraper';
import { Deduplicator } from './deduplicator';

// ─── Greenhouse boards ────────────────────────────────────────────────────────
const GREENHOUSE_BOARDS = [
    'airbnb', 'stripe', 'twitch', 'spacex', 'waymo', 'cruise', 'github',
    'reddit', 'cloudflare', 'discord', 'dropbox', 'figma', 'notion',
    'asana', 'airtable', 'roblox', 'coinbase', 'robinhood', 'brex',
    'plaid', 'doordash', 'instacart', 'benchling', 'samsara', 'verkada',
    'anduril', 'databricks', 'openai', 'scaleai', 'duolingo', 'toast',
    'canva', 'coupang', 'hudsonrivertrading', 'akuna',
    'citadel', 'citadelsecurities', 'imc', 'optiver',
].map(slug => `https://boards.greenhouse.io/${slug}`);

// ─── Lever boards ─────────────────────────────────────────────────────────────
const LEVER_BOARDS = [
    'netflix', 'atlassian', 'palantir', 'lyft',
    'grammarly', 'postman', 'miro', 'mercury', 'amplitude',
    'loom', 'intercom', 'zapier', 'sourcegraph', 'front',
    'watershed', 'modernhealth', 'hex', 'iter-ai',
    'datadog', 'hashicorp', 'cockroachdb',
].map(slug => `https://jobs.lever.co/${slug}`);

// ─── Ashby boards ─────────────────────────────────────────────────────────────
const ASHBY_BOARDS = [
    'scale-ai', 'rippling', 'retool', 'ramp', 'replit',
    'weights-and-biases', 'cohere', 'dbt-labs', 'vercel', 'linear',
    'supabase', 'arc', 'descript', 'coda', 'modal',
    'hex', 'posthog', 'incident-io', 'prefect', 'metaplane',
    'pika', 'imbue', 'mercor',
];

export interface ScrapeStats {
    totalNew: number;
    sources: Record<string, { scraped: number; new: number }>;
    timedOut: boolean;
    elapsedMs: number;
}

export class JobScheduler {
    private isRunning = false;

    // Hard stop at 52s — gives Vercel 8s of headroom before the 60s function limit
    private readonly TIMEOUT_MS = 52_000;

    async runDailyScrape(): Promise<ScrapeStats> {
        if (this.isRunning) {
            return { totalNew: 0, sources: {}, timedOut: false, elapsedMs: 0 };
        }
        this.isRunning = true;
        const startMs = Date.now();
        const deadline = startMs + this.TIMEOUT_MS;

        const stats: ScrapeStats = {
            totalNew: 0,
            sources: {},
            timedOut: false,
            elapsedMs: 0,
        };

        const deduplicator = new Deduplicator();
        const elapsed = () => Date.now() - startMs;
        const overTime = () => Date.now() >= deadline;

        console.log('=== Daily scrape started ===');

        try {
            // ── 1. SimplifyJobs — single fast API call, highest yield ──────────
            // Always run this first: one fetch returns 400-600 filtered jobs.
            console.log('[1/4] SimplifyJobs...');
            try {
                const jobs = await new SimplifyScraper().scrape();
                const newCount = await deduplicator.processJobs(jobs);
                stats.totalNew += newCount;
                stats.sources['simplify'] = { scraped: jobs.length, new: newCount };
                console.log(`  → ${newCount} new (${jobs.length} scraped) [${elapsed()}ms]`);
            } catch (e) {
                console.error('SimplifyJobs failed:', e);
                stats.sources['simplify'] = { scraped: 0, new: 0 };
            }

            // ── 2. Ashby — rotate through boards so all get covered over days ──
            if (!overTime()) {
                console.log('[2/4] Ashby boards...');
                const ashbyScraper = new AshbyScraper();
                let ashbyScraped = 0, ashbyNew = 0;
                // Rotate starting board by day so the full list cycles over ~week
                const dayOffset = Math.floor(Date.now() / 86_400_000) % ASHBY_BOARDS.length;
                const rotated = [...ASHBY_BOARDS.slice(dayOffset), ...ASHBY_BOARDS.slice(0, dayOffset)];
                for (const slug of rotated) {
                    if (overTime()) { stats.timedOut = true; break; }
                    try {
                        const jobs = await ashbyScraper.scrape(slug);
                        const newCount = await deduplicator.processJobs(jobs);
                        stats.totalNew += newCount;
                        ashbyScraped += jobs.length;
                        ashbyNew += newCount;
                    } catch (e) {
                        console.error(`  Ashby ${slug} failed:`, e);
                    }
                }
                stats.sources['ashby'] = { scraped: ashbyScraped, new: ashbyNew };
                console.log(`  → ${ashbyNew} new (${ashbyScraped} scraped) [${elapsed()}ms]`);
            }

            // ── 3. Greenhouse — rotate similarly ──────────────────────────────
            if (!overTime()) {
                console.log('[3/4] Greenhouse boards...');
                const greenhouseScraper = new GreenhouseScraper();
                let ghScraped = 0, ghNew = 0;
                const dayOffset = Math.floor(Date.now() / 86_400_000) % GREENHOUSE_BOARDS.length;
                const rotated = [...GREENHOUSE_BOARDS.slice(dayOffset), ...GREENHOUSE_BOARDS.slice(0, dayOffset)];
                for (const url of rotated) {
                    if (overTime()) { stats.timedOut = true; break; }
                    try {
                        const jobs = await greenhouseScraper.scrape(url);
                        const newCount = await deduplicator.processJobs(jobs);
                        stats.totalNew += newCount;
                        ghScraped += jobs.length;
                        ghNew += newCount;
                    } catch (e) {
                        console.error(`  Greenhouse ${url.split('/').pop()} failed:`, e);
                    }
                }
                stats.sources['greenhouse'] = { scraped: ghScraped, new: ghNew };
                console.log(`  → ${ghNew} new (${ghScraped} scraped) [${elapsed()}ms]`);
            }

            // ── 4. Lever — rotate similarly ───────────────────────────────────
            if (!overTime()) {
                console.log('[4/4] Lever boards...');
                const leverScraper = new LeverScraper();
                let lvScraped = 0, lvNew = 0;
                const dayOffset = Math.floor(Date.now() / 86_400_000) % LEVER_BOARDS.length;
                const rotated = [...LEVER_BOARDS.slice(dayOffset), ...LEVER_BOARDS.slice(0, dayOffset)];
                for (const url of rotated) {
                    if (overTime()) { stats.timedOut = true; break; }
                    try {
                        const jobs = await leverScraper.scrape(url);
                        const newCount = await deduplicator.processJobs(jobs);
                        stats.totalNew += newCount;
                        lvScraped += jobs.length;
                        lvNew += newCount;
                    } catch (e) {
                        console.error(`  Lever ${url.split('/').pop()} failed:`, e);
                    }
                }
                stats.sources['lever'] = { scraped: lvScraped, new: lvNew };
                console.log(`  → ${lvNew} new (${lvScraped} scraped) [${elapsed()}ms]`);
            }

        } finally {
            stats.elapsedMs = elapsed();
            this.isRunning = false;
            if (stats.timedOut) {
                console.warn(`Scrape hit the ${this.TIMEOUT_MS}ms limit — some boards skipped.`);
            }
            console.log(`=== Scrape done: ${stats.totalNew} new jobs in ${stats.elapsedMs}ms ===`);
        }

        return stats;
    }
}
