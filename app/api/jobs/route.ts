import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';

const IS_PLACEHOLDER = (desc: string) =>
    desc.length < 300 || desc.includes('Apply via the job posting link');

// Fire-and-forget background enrichment for jobs with placeholder descriptions
function backgroundEnrich(jobIds: string[]) {
    if (jobIds.length === 0) return;
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    // Stagger requests so we don't hammer external sites
    jobIds.forEach((id, i) => {
        setTimeout(() => {
            fetch(`${baseUrl}/api/jobs/${id}/enrich`, { method: 'POST' })
                .catch(() => { /* best-effort, ignore errors */ });
        }, i * 1500);
    });
}

export async function GET(request: NextRequest) {
    try {
        const session = await requireAuth();
        const { searchParams } = new URL(request.url);

        const page = parseInt(searchParams.get('page') || '1');
        const limit = parseInt(searchParams.get('limit') || '10');
        const skip = (page - 1) * limit;

        const jobs = await db.job.findMany({
            where: {
                isActive: true,
                jobReviews: { none: { userId: session.userId } },
            },
            orderBy: { dateFound: 'desc' },
            take: limit,
            skip,
        });

        // Kick off background enrichment for any placeholder-description jobs
        const toEnrich = jobs
            .filter(j => IS_PLACEHOLDER(j.description))
            .map(j => j.id);
        backgroundEnrich(toEnrich);

        return NextResponse.json({ jobs });
    } catch (error) {
        console.error('Error fetching jobs:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
