import { BaseScraper, ScrapedJob, extractJobTags } from './scraper-base';

interface AshbyPosting {
    id: string;
    title: string;
    locationName: string;
    workplaceType: string;      // "Remote" | "Hybrid" | "OnSite"
    employmentType: string;     // "FullTime" | "PartTime" | "Contract" | "Intern"
    publishedDate: string;      // "YYYY-MM-DD"
    teamName: string;
    departmentName: string;
    isListed: boolean;
}

const NON_US_INDICATORS = [
    'uk', 'london', 'united kingdom', 'canada', 'toronto', 'vancouver',
    'germany', 'berlin', 'india', 'bangalore', 'singapore', 'australia',
    'sydney', 'melbourne', 'ireland', 'dublin', 'netherlands', 'amsterdam',
    'france', 'paris', 'japan', 'tokyo',
];

export class AshbyScraper extends BaseScraper {
    async scrape(slug: string): Promise<ScrapedJob[]> {
        console.log(`Scraping Ashby board: ${slug}`);
        const boardUrl = `https://jobs.ashbyhq.com/${slug}`;

        let html: string;
        try {
            html = await this.fetchPage(boardUrl);
        } catch (error) {
            console.error(`Failed to fetch Ashby board ${slug}:`, error);
            return [];
        }

        const $ = this.parseHtml(html);

        // Ashby embeds all job data in Next.js __NEXT_DATA__ script tag
        const nextDataRaw = $('script#__NEXT_DATA__').html();
        if (!nextDataRaw) {
            console.warn(`No __NEXT_DATA__ found for Ashby board: ${slug}`);
            return [];
        }

        let nextData: any;
        try {
            nextData = JSON.parse(nextDataRaw);
        } catch {
            console.error(`Failed to parse __NEXT_DATA__ for ${slug}`);
            return [];
        }

        const postings: AshbyPosting[] = nextData?.props?.pageProps?.jobPostings ?? [];
        const companyName: string = nextData?.props?.pageProps?.organization?.name
            ?? nextData?.props?.pageProps?.organizationName
            ?? slug;

        const jobs: ScrapedJob[] = [];

        for (const posting of postings) {
            if (!posting.isListed) continue;
            if (!this.isRelevantJob(posting)) continue;
            if (!this.isUSLocation(posting.locationName)) continue;

            const applyUrl = `https://jobs.ashbyhq.com/${slug}/${posting.id}`;

            // Fetch the detail page for a real description
            let description = '';
            try {
                description = await this.fetchDescription(slug, posting.id);
                await this.delay(500);
            } catch (error) {
                // Fall back to a constructed description
                description = `${posting.title} internship at ${companyName}. Team: ${posting.teamName || posting.departmentName || 'Engineering'}. Location: ${posting.locationName || 'Remote'}. View full description at the job link.`;
            }

            if (!description) {
                description = `${posting.title} at ${companyName} (${posting.locationName || 'Remote'}). Apply via the job posting link.`;
            }

            const workplaceType = posting.workplaceType === 'OnSite'
                ? 'OnSite'
                : posting.workplaceType === 'Hybrid'
                    ? 'Hybrid'
                    : 'Remote';

            jobs.push({
                title: posting.title,
                company: companyName,
                location: posting.locationName || posting.workplaceType || 'Remote',
                description,
                applyUrl,
                source: 'ashby',
                externalId: posting.id,
                workplaceType,
                tags: extractJobTags(posting.title),
            });
        }

        console.log(`  ${slug}: ${jobs.length} internships found`);
        return jobs;
    }

    private isRelevantJob(posting: AshbyPosting): boolean {
        const title = posting.title.toLowerCase();

        // Include if employment type is explicitly intern
        if (posting.employmentType?.toLowerCase().includes('intern')) return true;

        // Otherwise check title for SWE internship keywords
        const roleKeywords = ['software', 'swe', 'developer', 'engineer', 'backend', 'frontend', 'full stack', 'ml', 'machine learning', 'data'];
        const typeKeywords = ['intern', 'internship', 'co-op', 'coop', 'student', 'summer'];

        const hasRole = roleKeywords.some(r => title.includes(r));
        const hasType = typeKeywords.some(t => title.includes(t));

        // Also check for 2026 in title
        const has2026 = title.includes('2026') || title.includes("'26");

        return hasRole && (hasType || has2026);
    }

    private isUSLocation(location: string): boolean {
        if (!location) return true; // no location = likely remote, include
        const l = location.toLowerCase();
        if (NON_US_INDICATORS.some(indicator => l.includes(indicator))) return false;
        return true;
    }

    private async fetchDescription(slug: string, postingId: string): Promise<string> {
        const detailUrl = `https://jobs.ashbyhq.com/${slug}/${postingId}`;
        const html = await this.fetchPage(detailUrl);
        const $ = this.parseHtml(html);

        // Try __NEXT_DATA__ for description
        const nextDataRaw = $('script#__NEXT_DATA__').html();
        if (nextDataRaw) {
            const nextData = JSON.parse(nextDataRaw);
            const descHtml: string =
                nextData?.props?.pageProps?.jobPosting?.descriptionHtml
                ?? nextData?.props?.pageProps?.jobPosting?.description
                ?? '';
            if (descHtml) {
                return descHtml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
            }
        }

        // Fallback: extract visible text from the job content area
        const content = $('.ashby-job-posting-brief-description, [class*="description"], [class*="content"]').first().text().trim();
        return content || '';
    }
}
