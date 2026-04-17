import * as cheerio from 'cheerio';

export interface ScrapedJob {
    title: string;
    company: string;
    location: string;
    description: string;
    applyUrl: string;
    source: string;
    externalId?: string;
    workplaceType?: string; // 'Remote' | 'Hybrid' | 'OnSite'
    tags?: string[];        // e.g. ['Frontend', 'ML/AI']
}

export function extractWorkplaceType(location: string, description?: string): string {
    const loc = location.toLowerCase();
    const desc = (description ?? '').toLowerCase();
    if (loc.includes('remote') || /fully remote|100% remote|work from anywhere/i.test(desc)) return 'Remote';
    if (loc.includes('hybrid') || /hybrid/i.test(desc)) return 'Hybrid';
    return 'OnSite';
}

export function extractJobTags(title: string): string[] {
    const t = title.toLowerCase();
    const tags: string[] = [];

    if (/\b(ml|machine learning|ai|artificial intelligence|deep learning|llm|nlp|computer vision)\b/.test(t)) tags.push('ML/AI');
    if (/\b(frontend|front-end|ui|ux|react|vue|angular|nextjs|next\.js)\b/.test(t)) tags.push('Frontend');
    if (/\b(backend|back-end|server|api|node\.?js|django|rails|golang|rust)\b/.test(t)) tags.push('Backend');
    if (/\b(full.?stack|fullstack)\b/.test(t)) tags.push('Full Stack');
    if (/\b(mobile|ios|android|flutter|react native|swift|kotlin)\b/.test(t)) tags.push('Mobile');
    if (/\b(data science|data scientist|data analyst|analytics|data engineer)\b/.test(t)) tags.push('Data');
    if (/\b(security|cybersecurity|cryptography|appsec|infosec|pen test)\b/.test(t)) tags.push('Security');
    if (/\b(devops|platform|infrastructure|sre|site reliability|cloud|kubernetes|k8s)\b/.test(t)) tags.push('DevOps');
    if (/\b(embedded|firmware|hardware|fpga|rtos|systems)\b/.test(t)) tags.push('Systems');
    if (/\b(game|gaming|unity|unreal|graphics|simulation)\b/.test(t)) tags.push('Gaming');
    if (/\b(quant|quantitative|trading|finance|algo)\b/.test(t)) tags.push('Quant');

    if (tags.length === 0) tags.push('Software Engineering');
    return tags;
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
