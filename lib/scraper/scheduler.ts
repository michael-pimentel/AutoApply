import cron from 'node-cron';
import { WebSearchScraper } from './web-search-scraper';
import { GreenhouseScraper } from './greenhouse-scraper';
import { LeverScraper } from './lever-scraper';
import { Deduplicator } from './deduplicator';

// Default list of companies to always scrape
const DEFAULT_GREENHOUSE_BOARDS = [
    'https://boards.greenhouse.io/airbnb',
    'https://boards.greenhouse.io/stripe',
    'https://boards.greenhouse.io/twitch',
    'https://boards.greenhouse.io/spacex',
    'https://boards.greenhouse.io/waymo',
    'https://boards.greenhouse.io/cruise',
    'https://boards.greenhouse.io/github',
];

const DEFAULT_LEVER_BOARDS = [
    'https://jobs.lever.co/netflix',
    'https://jobs.lever.co/atlassian',
    'https://jobs.lever.co/palantir',
    'https://jobs.lever.co/lyft',
];

export class JobScheduler {
    private isRunning = false;

    constructor() {
        // Schedule generic scrape everyday at 9 AM
        cron.schedule('0 9 * * *', () => {
            this.runDailyScrape();
        });

        // Schedule discovery scrape once a week (Monday 10 AM)
        cron.schedule('0 10 * * 1', () => {
            this.runDiscovery();
        });
    }

    async runDailyScrape() {
        if (this.isRunning) return;
        this.isRunning = true;
        console.log('Starting daily scrape...');

        const deduplicator = new Deduplicator();
        const greenhouseScraper = new GreenhouseScraper();
        const leverScraper = new LeverScraper();

        try {
            // Scrape default Greenhouse boards
            for (const url of DEFAULT_GREENHOUSE_BOARDS) {
                try {
                    const jobs = await greenhouseScraper.scrape(url);
                    await deduplicator.processJobs(jobs);
                } catch (e) {
                    console.error(`Error scraping ${url}:`, e);
                }
            }

            // Scrape default Lever boards
            for (const url of DEFAULT_LEVER_BOARDS) {
                try {
                    const jobs = await leverScraper.scrape(url);
                    await deduplicator.processJobs(jobs);
                } catch (e) {
                    console.error(`Error scraping ${url}:`, e);
                }
            }

            console.log('Daily scrape completed.');
        } catch (error) {
            console.error('Daily scrape failed:', error);
        } finally {
            this.isRunning = false;
        }
    }

    async runDiscovery() {
        console.log('Running job discovery...');
        const searchScraper = new WebSearchScraper();
        await searchScraper.discoverAndScrape();
    }
}

// Singleton instance
let scheduler: JobScheduler | null = null;

export function initScheduler() {
    if (!scheduler) {
        scheduler = new JobScheduler();
    }
    return scheduler;
}
