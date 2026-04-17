import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { scoreAndSortJobs } from '@/lib/scoring/job-scorer';

const IS_PLACEHOLDER = (desc: string) =>
    desc.length < 300 || desc.includes('Apply via the job posting link');

function backgroundEnrich(jobIds: string[]) {
    if (jobIds.length === 0) return;
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    jobIds.forEach((id, i) => {
        setTimeout(() => {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);
            fetch(`${baseUrl}/api/jobs/${id}/enrich`, { method: 'POST', signal: controller.signal })
                .catch(() => { /* best-effort */ })
                .finally(() => clearTimeout(timeout));
        }, i * 1500);
    });
}

export async function GET(request: NextRequest) {
    try {
        const session = await requireAuth();
        const { searchParams } = new URL(request.url);

        const page = parseInt(searchParams.get('page') || '1');
        // Fetch more than needed so scoring has a good pool to pick from
        const limit = parseInt(searchParams.get('limit') || '10');
        const fetchLimit = Math.min(limit * 3, 150);
        const skip = (page - 1) * limit;

        const [jobs, profile] = await Promise.all([
            db.job.findMany({
                where: {
                    isActive: true,
                    jobReviews: { none: { userId: session.userId } },
                },
                orderBy: { dateFound: 'desc' },
                take: fetchLimit,
                skip,
            }),
            db.userProfile.findUnique({ where: { userId: session.userId } }),
        ]);

        // Kick off background enrichment for placeholder-description jobs
        const toEnrich = jobs
            .filter(j => IS_PLACEHOLDER(j.description))
            .map(j => j.id);
        backgroundEnrich(toEnrich);

        // Score and sort by relevance, then return the requested limit
        const scored = scoreAndSortJobs(jobs, profile);
        const result = limit < fetchLimit ? scored.slice(0, limit) : scored;

        return NextResponse.json({ jobs: result });
    } catch (error) {
        console.error('Error fetching jobs:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
