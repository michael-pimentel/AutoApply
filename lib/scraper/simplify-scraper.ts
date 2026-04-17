import { ScrapedJob, extractWorkplaceType, extractJobTags } from './scraper-base';

const SIMPLIFY_JSON_URL =
    'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json';

interface SimplifyEntry {
    id: string;
    company_name: string;
    title: string;
    active: boolean;
    is_visible: boolean;
    category: string;
    terms: string[];
    locations: string[];
    url: string;
    date_posted: number;
    sponsorship: string;
}

const NON_US_INDICATORS = [
    'uk', 'london', 'united kingdom', 'canada', 'toronto', 'vancouver',
    'germany', 'berlin', 'india', 'bangalore', 'singapore', 'australia',
    'sydney', 'melbourne', 'ireland', 'dublin', 'netherlands', 'amsterdam',
    'france', 'paris', 'japan', 'tokyo', 'china', 'beijing', 'shanghai',
    'brazil', 'israel', 'tel aviv', 'remote - emea', 'remote - apac',
    'remote - latam',
];

export class SimplifyScraper {
    async scrape(): Promise<ScrapedJob[]> {
        console.log('Fetching SimplifyJobs listings...');

        let entries: SimplifyEntry[];
        try {
            const res = await fetch(SIMPLIFY_JSON_URL, {
                headers: { 'User-Agent': 'AutoApply/1.0' },
            });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}: ${res.statusText}`);
            }
            entries = await res.json();
        } catch (error) {
            console.error('Failed to fetch SimplifyJobs JSON:', error);
            return [];
        }

        const jobs: ScrapedJob[] = [];

        for (const entry of entries) {
            // Only active, visible Software internships targeting 2026
            if (!entry.active) continue;
            if (!entry.is_visible) continue;
            if (!entry.category?.toLowerCase().includes('software')) continue;
            if (!entry.terms?.some(t => t.includes('2026'))) continue;
            if (!entry.url) continue;

            // Skip non-US listings
            const locationStr = (entry.locations ?? []).join(' ').toLowerCase();
            if (NON_US_INDICATORS.some(indicator => locationStr.includes(indicator))) {
                // Allow "Remote" entries unless they have a specific non-US qualifier
                const isRemoteOnly = locationStr.includes('remote') && !locationStr.match(/remote\s*[-–]\s*(emea|apac|latam)/i);
                if (!isRemoteOnly) continue;
            }

            const location = entry.locations?.join(' | ') || 'Location TBD';
            const terms = entry.terms?.join(', ') || 'Summer 2026';

            jobs.push({
                title: entry.title,
                company: entry.company_name,
                location,
                description: `${entry.title} internship at ${entry.company_name}. Location: ${location}. Term: ${terms}. View the full job description and apply at the link below.`,
                applyUrl: entry.url,
                source: 'simplify',
                externalId: entry.id,
                workplaceType: extractWorkplaceType(location),
                tags: extractJobTags(entry.title),
            });
        }

        console.log(`SimplifyJobs: ${jobs.length} relevant internships found (from ${entries.length} total)`);
        return jobs;
    }
}
