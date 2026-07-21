import { db } from '@/lib/db/db';
import { ScrapedJob } from './scraper-base';

const TRUSTED_SOURCES = new Set(['greenhouse', 'lever', 'ashby', 'simplify', 'workday']);
const TRUSTED_DOMAINS = ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'ashby.io', 'myworkdayjobs.com'];

export class Deduplicator {
    private isTrusted(job: ScrapedJob): boolean {
        if (job.source && TRUSTED_SOURCES.has(job.source)) return true;
        return TRUSTED_DOMAINS.some(d => job.applyUrl.includes(d));
    }

    async processJobs(jobs: ScrapedJob[]): Promise<number> {
        let newJobsCount = 0;

        for (const job of jobs) {
            if (!this.isTrusted(job)) continue;
            if (await this.isDuplicate(job)) {
                await this.updateExistingJob(job);
                continue;
            }

            await this.saveNewJob(job);
            newJobsCount++;
        }

        return newJobsCount;
    }

    private async isDuplicate(job: ScrapedJob): Promise<boolean> {
        // Basic deduplication: Company + Title + ApplyUrl
        const existing = await db.job.findFirst({
            where: {
                company: job.company,
                title: job.title,
                applyUrl: job.applyUrl,
            },
        });

        return !!existing;
    }

    private async saveNewJob(job: ScrapedJob) {
        await db.job.create({
            data: {
                title: job.title,
                company: job.company,
                location: job.location,
                description: job.description,
                applyUrl: job.applyUrl,
                source: job.source,
                isActive: true,
            },
        });
    }

    private async updateExistingJob(job: ScrapedJob) {
        // Just ensure it's marked active
        await db.job.updateMany({
            where: {
                company: job.company,
                title: job.title,
                applyUrl: job.applyUrl,
            },
            data: {
                isActive: true,
                // Update description if needed?
            },
        });
    }
}
