import { NextResponse } from 'next/server';
import { initScheduler } from '@/lib/scraper/scheduler';
import { requireAuth } from '@/lib/auth/session';

export async function POST() {
    try {
        await requireAuth();

        // Trigger the scrape in background
        const scheduler = initScheduler();

        // Don't await, let it run
        scheduler.runDailyScrape().catch(console.error);

        return NextResponse.json({
            success: true,
            message: 'Scraping started in background'
        });
    } catch (error) {
        return NextResponse.json(
            { error: 'Unauthorized' },
            { status: 401 }
        );
    }
}
