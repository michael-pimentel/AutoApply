import puppeteer from 'puppeteer';
import { GreenhouseScraper } from './greenhouse-scraper';
import { LeverScraper } from './lever-scraper';
import { Deduplicator } from './deduplicator';

export class WebSearchScraper {
    private deduplicator: Deduplicator;

    constructor() {
        this.deduplicator = new Deduplicator();
    }

    async discoverAndScrape() {
        console.log('Starting job discovery...');

        // 1. Discover new job boards
        const greenhouseUrls = await this.searchForBoards('site:boards.greenhouse.io software engineer intern 2026');
        const leverUrls = await this.searchForBoards('site:jobs.lever.co software engineer intern 2026');

        console.log(`Found ${greenhouseUrls.length} Greenhouse boards and ${leverUrls.length} Lever boards`);

        // 2. Scrape found boards
        const greenhouseScraper = new GreenhouseScraper();
        for (const url of greenhouseUrls) {
            console.log(`Scraping Greenhouse board: ${url}`);
            try {
                const jobs = await greenhouseScraper.scrape(url);
                await this.deduplicator.processJobs(jobs);
            } catch (error) {
                console.error(`Failed to scrape ${url}:`, error);
            }
        }

        const leverScraper = new LeverScraper();
        for (const url of leverUrls) {
            console.log(`Scraping Lever board: ${url}`);
            try {
                const jobs = await leverScraper.scrape(url);
                await this.deduplicator.processJobs(jobs);
            } catch (error) {
                console.error(`Failed to scrape ${url}:`, error);
            }
        }
    }

    private async searchForBoards(query: string): Promise<string[]> {
        const browser = await puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const page = await browser.newPage();
        const urls = new Set<string>();

        try {
            // Use DuckDuckGo HTML version for easier scraping without JS
            await page.goto(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);

            const links = await page.$$eval('.result__a', (anchors: Element[]) => anchors.map(a => (a as HTMLAnchorElement).href));

            for (const link of links) {
                // Extract the board URL (base URL without specific job ID)
                const cleanUrl = this.normalizeBoardUrl(link);
                if (cleanUrl) {
                    urls.add(cleanUrl);
                }
            }
        } catch (error) {
            console.error('Search failed:', error);
        } finally {
            await browser.close();
        }

        return Array.from(urls);
    }

    private normalizeBoardUrl(url: string): string | null {
        try {
            const u = new URL(url);

            if (u.hostname === 'boards.greenhouse.io') {
                // Return https://boards.greenhouse.io/<company>
                const parts = u.pathname.split('/').filter(p => p);
                if (parts.length >= 1) {
                    return `https://boards.greenhouse.io/${parts[0]}`;
                }
            }

            if (u.hostname === 'jobs.lever.co') {
                // Return https://jobs.lever.co/<company>
                const parts = u.pathname.split('/').filter(p => p);
                if (parts.length >= 1) {
                    return `https://jobs.lever.co/${parts[0]}`;
                }
            }

            return null;
        } catch {
            return null;
        }
    }
}
