import { NextResponse } from 'next/server';
import { JobScheduler } from '@/lib/scraper/scheduler';
import { requireAuth } from '@/lib/auth/session';

export async function POST() {
    try {
        await requireAuth();

        const scheduler = new JobScheduler();
        const stats = await scheduler.runDailyScrape();

        return NextResponse.json({ success: true, ...stats });
    } catch (error) {
        return NextResponse.json(
            { error: 'Unauthorized' },
            { status: 401 }
        );
    }
}
