import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import { runStage1 } from '@/lib/filter/run-stage1';
import { getResumeText } from '@/lib/scoring/get-resume-text';
import TriageInterface, { type TriageJob } from '@/components/TriageInterface';
import { classifyLevel, classifyRegions, classifyRole, parseSalary } from '@/lib/filter/classify';

function startOfToday(): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}

export default async function TriagePage() {
    const session = await getSession();
    if (!session) redirect('/auth/login');

    const stage1 = await runStage1(session.userId, { maxAgeDays: 30 });


    let resumeText = '';
    try {
        resumeText = await getResumeText(session.userId);
    } catch {
        // No resume yet -- only gates the on-click LLM scoring UI below.
    }

    // heuristicScore is precomputed at ingest time (lib/ingest.ts) -- this page only
    // ever reads it, it never computes on render. A job showing `null` here means
    // ingest hasn't scored it yet (e.g. it predates the backfill and the backfill
    // script hasn't been run), not that scoring is happening right now.
    const scored = [...stage1.survivors].sort((a, b) => (b.reviewHeuristicScore ?? 0) - (a.reviewHeuristicScore ?? 0));

    const today = startOfToday();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [shortlisted, appliedThisWeek] = await Promise.all([
        db.jobReview.count({ where: { status: 'SHORTLIST' } }),
        db.jobReview.count({ where: { status: 'APPLIED', reviewedAt: { gte: weekAgo } } }),
    ]);

    const newToday = scored.filter(j => j.firstSeenAt >= today).length;
    const remaining = scored.filter(j => (j.reviewStatus ?? 'NEW') === 'NEW').length;

    const jobs: TriageJob[] = scored.map(j => {
        const salary = j.salaryMin != null || j.salaryMax != null
            ? { min: j.salaryMin ?? j.salaryMax!, max: j.salaryMax ?? j.salaryMin! }
            : parseSalary(j.descriptionText);
        return {
        id: j.id,
        title: j.title,
        companyId: j.companyId,
        companyName: j.companyName,
        location: j.location,
        remote: j.remote,
        applyUrl: j.applyUrl,
        postedAt: j.postedAt ? j.postedAt.toISOString() : null,
        firstSeenAt: j.firstSeenAt.toISOString(),
        hasRealPostedDate: j.postedAt != null,
        descriptionHtml: j.descriptionHtml,
        descriptionText: j.descriptionText,
        heuristicScore: j.reviewHeuristicScore,
        llmScore: j.reviewScore,
        llmReason: j.reviewScoreReason,
        status: j.reviewStatus ?? 'NEW',
        role: classifyRole(j.title) ?? 'swe',
        level: classifyLevel(j.title),
        regions: classifyRegions(j.location, j.remote),
        salaryMin: salary?.min ?? null,
        salaryMax: salary?.max ?? null,
    };
    });

    return (
        <TriageInterface
            initialJobs={jobs}
            stats={{ newToday, remaining, shortlisted, appliedThisWeek }}
            hasResume={resumeText.length > 0}
        />
    );
}
