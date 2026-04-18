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

// Classify a job location relative to the user's location string
function getLocationTier(jobLocation: string, userLocation: string | null): 'remote' | 'local' | 'instate' | 'national' {
    const loc = jobLocation.toLowerCase();
    if (loc.includes('remote')) return 'remote';
    if (!userLocation) return 'national';

    // Extract 2-letter state abbreviation from "City, ST" format
    const stateMatch = userLocation.match(/,\s*([A-Za-z]{2})\s*$/);
    const userState = stateMatch?.[1]?.toLowerCase();
    if (!userState) return 'national';

    if (loc.includes(userState)) {
        const userCity = userLocation.split(',')[0]?.toLowerCase().trim();
        if (userCity && userCity.length > 2 && loc.includes(userCity)) return 'local';
        return 'instate';
    }

    return 'national';
}

export async function GET(request: NextRequest) {
    try {
        const session = await requireAuth();
        const { searchParams } = new URL(request.url);

        const page = parseInt(searchParams.get('page') || '1');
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

        const userLocation = profile?.location ?? null;

        // Score, sort by relevance+recency, then attach derived fields
        const scored = scoreAndSortJobs(jobs, profile);
        const result = scored.slice(0, limit).map(j => ({
            ...j,
            tags: j.tags ? (() => { try { return JSON.parse(j.tags!); } catch { return []; } })() : [],
            locationTier: getLocationTier(j.location, userLocation),
        }));

        return NextResponse.json({ jobs: result });
    } catch (error) {
        console.error('Error fetching jobs:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
