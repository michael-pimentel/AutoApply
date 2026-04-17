import { BaseScraper, ScrapedJob, extractWorkplaceType, extractJobTags } from './scraper-base';

export class LeverScraper extends BaseScraper {
    async scrape(boardUrl: string): Promise<ScrapedJob[]> {
        const jobs: ScrapedJob[] = [];
        const html = await this.fetchPage(boardUrl);
        const $ = this.parseHtml(html);

        // Lever title is often image alt or just h1
        const companyName = $('title').text().split('-')[0].trim();

        // Get all job postings
        const postings = $('.posting');
        const postingElements = postings.toArray();

        for (const element of postingElements) {
            const $el = $(element);
            const title = $el.find('h5').text().trim();
            const location = $el.find('.sort-by-location').text().trim();
            const relativeUrl = $el.find('.posting-title').attr('href');

            if (!title || !relativeUrl) continue;

            if (!this.isRelevantJob(title)) continue;
            if (!this.isUSLocation(location)) continue;

            try {
                const detailHtml = await this.fetchPage(relativeUrl);
                const $detail = this.parseHtml(detailHtml);

                // Lever descriptions usually in .content
                const description = $detail('.content').html() || '';

                if (!this.is2026Internship(title, description)) continue;

                jobs.push({
                    title,
                    company: companyName,
                    location,
                    description: this.cleanDescription(description),
                    applyUrl: relativeUrl,
                    source: 'lever',
                    externalId: relativeUrl.split('/').pop(),
                    workplaceType: extractWorkplaceType(location),
                    tags: extractJobTags(title),
                });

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

        return roles.some(r => t.includes(r)) && types.some(type => t.includes(type));
    }

    private isUSLocation(location: string): boolean {
        const l = location.toLowerCase();
        const nonUs = ['uk', 'london', 'canada', 'toronto', 'vancouver', 'germany', 'berlin', 'india', 'singapore', 'remote - emea', 'remote - apac'];

        if (nonUs.some(c => l.includes(c))) return false;
        return true;
    }

    private is2026Internship(title: string, description: string): boolean {
        const text = (title + ' ' + description).toLowerCase();
        return text.includes('2026') || text.includes('26');
    }

    private cleanDescription(html: string): string {
        return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
}
