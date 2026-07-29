import { db as defaultDb } from '../db/db';
import { scoreJobs, type ScoringDb } from './score-jobs';
import type { LLMProvider } from '../llm/providers';

export interface SingleJobRecord {
    id: string;
    title: string;
    descriptionText: string | null;
    descriptionHtml: string | null;
    firstSeenAt: Date;
    companyName: string;
    reviewScore: number | null;
    reviewScoreReason: string | null;
}

export interface SingleJobDb extends ScoringDb {
    job: {
        findUnique(args: { where: { id: string } }): Promise<SingleJobRecord | null>;
    };
}

/** Adapts the real PrismaClient to SingleJobDb's flattened shape (companyName and
 *  reviewScore live on related tables, not on Job's own columns). */
const realSingleJobDb: SingleJobDb = {
    job: {
        async findUnique({ where }) {
            const job = await defaultDb.job.findUnique({
                where,
                select: {
                    id: true,
                    title: true,
                    descriptionText: true,
                    descriptionHtml: true,
                    firstSeenAt: true,
                    company: { select: { name: true } },
                    review: { select: { score: true, scoreReason: true } },
                },
            });
            if (!job) return null;
            return {
                id: job.id,
                title: job.title,
                descriptionText: job.descriptionText,
                descriptionHtml: job.descriptionHtml,
                firstSeenAt: job.firstSeenAt,
                companyName: job.company.name,
                reviewScore: job.review?.score ?? null,
                reviewScoreReason: job.review?.scoreReason ?? null,
            };
        },
    },
    jobReview: (defaultDb as unknown as ScoringDb).jobReview,
};

export interface ScoreSingleJobResult {
    found: boolean;
    score: number | null;
    reason: string | null;
    cached: boolean;
}

/**
 * The cache-hit/cache-miss decision for on-click scoring: if the job already has a
 * score, return it with no LLM call at all. Otherwise score exactly this one job
 * (via the same batching/retry/write logic Phase 5 built, just with a single-item
 * batch) and return the fresh result.
 */
export async function scoreSingleJob(
    jobId: string,
    resumeText: string,
    options: { provider?: LLMProvider; db?: SingleJobDb } = {}
): Promise<ScoreSingleJobResult> {
    const db = options.db ?? realSingleJobDb;

    const job = await db.job.findUnique({ where: { id: jobId } });
    if (!job) {
        return { found: false, score: null, reason: null, cached: false };
    }

    if (job.reviewScore != null) {
        return { found: true, score: job.reviewScore, reason: job.reviewScoreReason, cached: true };
    }

    const summary = await scoreJobs(
        [{
            id: job.id,
            title: job.title,
            companyName: job.companyName,
            descriptionText: job.descriptionText,
            descriptionHtml: job.descriptionHtml,
            firstSeenAt: job.firstSeenAt,
            reviewScore: null,
        }],
        resumeText,
        { provider: options.provider, db, cap: 1 }
    );

    if (summary.scored !== 1) {
        return { found: true, score: null, reason: null, cached: false };
    }

    const updated = await db.job.findUnique({ where: { id: jobId } });
    return { found: true, score: updated?.reviewScore ?? null, reason: updated?.reviewScoreReason ?? null, cached: false };
}
