import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { runIngest, getResumeKeywordsForIngest, getTitleFilterForIngest } from '@/lib/ingest';

// Same ingest as /api/ingest, but for the "Scan for new jobs" button in the triage UI --
// authenticated by the logged-in session (a cookie the browser already has) instead of
// CRON_SECRET (a header only a server-to-server caller like Vercel Cron would send).
export async function POST() {
    const session = await getSession();
    if (!session) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const resumeKeywords = await getResumeKeywordsForIngest();
        const titleFilter = await getTitleFilterForIngest();
        const summary = await runIngest({ resumeKeywords, titleFilter });
        return NextResponse.json(summary);
    } catch (error) {
        console.error('Ingest error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
