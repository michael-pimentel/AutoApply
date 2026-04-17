import { NextResponse } from 'next/server';
import { JobScheduler } from '@/lib/scraper/scheduler';

// This route is called by Vercel Cron (configured in vercel.json)
// It is protected by a shared secret set in CRON_SECRET env var
export async function GET(request: Request) {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const scheduler = new JobScheduler();
        // Run in background — Vercel cron has a 60s timeout on Hobby plan
        scheduler.runDailyScrape().catch(console.error);
        return NextResponse.json({ success: true, message: 'Scrape started' });
    } catch (error) {
        console.error('Cron scrape error:', error);
        return NextResponse.json({ error: 'Scrape failed' }, { status: 500 });
    }
}
