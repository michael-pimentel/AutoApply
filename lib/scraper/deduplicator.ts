import { db } from '@/lib/db/db';
import { ScrapedJob } from './scraper-base';

export class Deduplicator {
    async processJobs(jobs: ScrapedJob[]): Promise<number> {
        let newJobsCount = 0;

        for (const job of jobs) {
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
                workplaceType: job.workplaceType ?? null,
                tags: job.tags ? JSON.stringify(job.tags) : null,
            },
        });
    }

    private async updateExistingJob(job: ScrapedJob) {
        await db.job.updateMany({
            where: {
                company: job.company,
                title: job.title,
                applyUrl: job.applyUrl,
            },
            data: {
                isActive: true,
                workplaceType: job.workplaceType ?? undefined,
                tags: job.tags ? JSON.stringify(job.tags) : undefined,
            },
        });
    }
}
