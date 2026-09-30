import { NextRequest, NextResponse } from 'next/server';
import { runIngest, getResumeKeywordsForIngest, getTitleFilterForIngest } from '@/lib/ingest';

async function handleIngest(request: NextRequest) {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
        // Refuse rather than run an open, unauthenticated ingest endpoint.
        console.error('CRON_SECRET is not set -- refusing to run /api/ingest');
        return NextResponse.json({ error: 'Ingest is not configured' }, { status: 500 });
    }

    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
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

// Vercel Cron triggers jobs with a GET request (auto-attaching
// `Authorization: Bearer $CRON_SECRET` when that env var is set on the project) --
// POST is also exposed for manual/local triggering, per spec. Both run the same check.
export const GET = handleIngest;
export const POST = handleIngest;
