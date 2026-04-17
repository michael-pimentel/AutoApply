import { NextResponse } from 'next/server';
import { JobScheduler } from '@/lib/scraper/scheduler';
import { db } from '@/lib/db/db';

// Vercel Hobby plan: 60s max function duration
export const maxDuration = 60;

export async function GET(request: Request) {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        // Prune jobs older than 28 days with no user activity
        const cutoff = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000);
        const deleted = await db.job.deleteMany({
            where: {
                dateFound: { lt: cutoff },
                jobReviews: { none: {} },
                applications: { none: {} },
            },
        });
        console.log(`Pruned ${deleted.count} stale jobs`);

        // Await the scrape — background tasks get killed immediately after response on Vercel serverless.
        // The scheduler stops itself if it's running close to the 60s limit.
        const scheduler = new JobScheduler();
        const stats = await scheduler.runDailyScrape();

        console.log('Cron complete:', stats);
        return NextResponse.json({ success: true, pruned: deleted.count, ...stats });
    } catch (error) {
        console.error('Cron scrape error:', error);
        return NextResponse.json({ error: 'Scrape failed' }, { status: 500 });
    }
}
