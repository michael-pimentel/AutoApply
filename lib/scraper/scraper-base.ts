import * as cheerio from 'cheerio';

export interface ScrapedJob {
    title: string;
    company: string;
    location: string;
    description: string;
    applyUrl: string;
    source: string;
    externalId?: string;
}

export abstract class BaseScraper {
    protected userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36';

    async fetchPage(url: string): Promise<string> {
        try {
            const response = await fetch(url, {
                headers: {
                    'User-Agent': this.userAgent,
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                },
            });

            if (!response.ok) {
                throw new Error(`Failed to fetch page: ${response.status} ${response.statusText}`);
            }

            return await response.text();
        } catch (error) {
            console.error(`Error fetching ${url}:`, error);
            throw error;
        }
    }

    protected parseHtml(html: string): cheerio.CheerioAPI {
        return cheerio.load(html);
    }

    protected delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    abstract scrape(url: string): Promise<ScrapedJob[]>;
}
