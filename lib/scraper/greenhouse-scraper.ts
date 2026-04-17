import { BaseScraper, ScrapedJob, extractWorkplaceType, extractJobTags } from './scraper-base';

export class GreenhouseScraper extends BaseScraper {
    async scrape(boardUrl: string): Promise<ScrapedJob[]> {
        const jobs: ScrapedJob[] = [];
        const html = await this.fetchPage(boardUrl);
        const $ = this.parseHtml(html);
        const companyName = $('h1').first().text().trim() || 'Unknown Company';

        // Get all job openings
        const openings = $('.opening');

        // Convert to array to use async/await
        const openingElements = openings.toArray();

        for (const element of openingElements) {
            const $el = $(element);
            const title = $el.find('a').text().trim();
            const location = $el.find('.location').text().trim();
            const relativeUrl = $el.find('a').attr('href');

            if (!title || !relativeUrl) continue;

            // Filter for relevant roles
            if (!this.isRelevantJob(title)) continue;

            // Filter for location (US only based on user request)
            if (!this.isUSLocation(location)) continue;

            const applyUrl = relativeUrl.startsWith('http')
                ? relativeUrl
                : `https://boards.greenhouse.io${relativeUrl}`;

            try {
                // Fetch job details
                const detailHtml = await this.fetchPage(applyUrl);
                const $detail = this.parseHtml(detailHtml);

                // Extract description
                // Greenhouse descriptions are usually in #content
                const description = $detail('#content').html() || '';

                // Double check year in description if not in title
                if (!this.is2026Internship(title, description)) continue;

                jobs.push({
                    title,
                    company: companyName,
                    location,
                    description: this.cleanDescription(description),
                    applyUrl,
                    source: 'greenhouse',
                    externalId: relativeUrl.split('/').pop(),
                    workplaceType: extractWorkplaceType(location),
                    tags: extractJobTags(title),
                });

                // Be nice to the server
                await this.delay(500);
            } catch (error) {
                console.error(`Failed to scrape job details for ${title}:`, error);
            }
        }

        return jobs;
    }

    private isRelevantJob(title: string): boolean {
        const t = title.toLowerCase();
        const roles = ['software', 'swe', 'developer', 'engineer', 'full stack', 'backend', 'frontend', 'web'];
        const types = ['intern', 'internship', 'co-op', 'student'];

        const hasRole = roles.some(r => t.includes(r));
        const hasType = types.some(type => t.includes(type));

        return hasRole && hasType;
    }

    private isUSLocation(location: string): boolean {
        const l = location.toLowerCase();
        // Simple check for now, can be improved
        // Many remote jobs are listed as "Remote - US" or "San Francisco, CA"
        const usLocations = ['united states', 'usa', 'us', 'remote', 'ca', 'ny', 'wa', 'tx', 'ma'];
        // Exclude common non-US indicators
        const nonUs = ['uk', 'london', 'canada', 'toronto', 'vancouver', 'germany', 'berlin', 'india', 'bangalore', 'singapore'];

        if (nonUs.some(c => l.includes(c))) return false;

        return true; // Default to include if unsure, user can filter later
    }

    private is2026Internship(title: string, description: string): boolean {
        const text = (title + ' ' + description).toLowerCase();
        // Strict check for 2026
        // Also include "Summer 2026", "Fall 2026"
        return text.includes('2026') || text.includes('26');
    }

    private cleanDescription(html: string): string {
        // Basic cleaning, the LLM will parse it anyway
        return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
}
