import { db as defaultDb } from '../db/db';
import { getLLMProvider } from '../llm/providers';
import type { LLMProvider } from '../llm/providers';
import { buildScoringPrompt, SCORING_SYSTEM_PROMPT } from './prompt';
import { ScoreResponseSchema } from './types';
import type { ScoreEntry, ScoringCandidate, ScoringSummary } from './types';

const BATCH_SIZE = 10;
const DEFAULT_CAP = 200;

/** The slice of PrismaClient scoreJobs writes to -- injectable so tests don't need a real DB. */
export interface ScoringDb {
    jobReview: {
        upsert(args: {
            where: { jobId: string };
            create: { jobId: string; status: 'NEW'; score: number; scoreReason: string };
            update: { score: number; scoreReason: string };
        }): Promise<unknown>;
    };
}

function extractJsonArray(raw: string): unknown {
    const match = raw.match(/\[[\s\S]*\]/);
    if (!match) throw new Error('No JSON array found in LLM response');
    return JSON.parse(match[0]);
}

async function scoreBatchOnce(
    provider: LLMProvider,
    batch: ScoringCandidate[],
    resumeText: string
): Promise<{ entries: ScoreEntry[]; usage?: { promptTokens: number; completionTokens: number } }> {
    const prompt = buildScoringPrompt(batch, resumeText);
    const result = await provider.complete([
        { role: 'system', content: SCORING_SYSTEM_PROMPT },
        { role: 'user', content: prompt },
    ]);
    const entries = ScoreResponseSchema.parse(extractJsonArray(result.content));
    return { entries, usage: result.usage };
}

export interface ScoreJobsOptions {
    provider?: LLMProvider;
    db?: ScoringDb;
    cap?: number;
}

/**
 * Scores stage-1 survivors that don't already have a cached score, batched 10/call,
 * newest-first up to `cap`. A batch whose response fails to parse/validate is retried
 * once; if it fails again, that batch's jobs are left unscored (no write) rather than
 * aborting the run.
 */
export async function scoreJobs(
    candidates: ScoringCandidate[],
    resumeText: string,
    options: ScoreJobsOptions = {}
): Promise<ScoringSummary> {
    const provider = options.provider ?? getLLMProvider();
    const db = options.db ?? (defaultDb as unknown as ScoringDb);
    const cap = options.cap ?? (Number(process.env.SCORE_MAX_PER_RUN) || DEFAULT_CAP);

    const uncached = candidates.filter(c => c.reviewScore == null);
    const skippedAlreadyCached = candidates.length - uncached.length;

    // Newest first, so a capped run scores the freshest postings rather than
    // whatever happened to sort first.
    const sorted = [...uncached].sort((a, b) => b.firstSeenAt.getTime() - a.firstSeenAt.getTime());
    const toScore = sorted.slice(0, cap);
    const skippedOverCap = sorted.length - toScore.length;

    let scored = 0;
    let unscored = 0;
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let hasUsageData = false;
    const scores: number[] = [];

    for (let i = 0; i < toScore.length; i += BATCH_SIZE) {
        const batch = toScore.slice(i, i + BATCH_SIZE);

        let result;
        try {
            result = await scoreBatchOnce(provider, batch, resumeText);
        } catch {
            try {
                result = await scoreBatchOnce(provider, batch, resumeText); // one retry
            } catch {
                unscored += batch.length;
                continue;
            }
        }

        if (result.usage) {
            hasUsageData = true;
            totalPromptTokens += result.usage.promptTokens;
            totalCompletionTokens += result.usage.completionTokens;
        }

        const byId = new Map(result.entries.map(e => [e.jobId, e]));
        for (const job of batch) {
            const entry = byId.get(job.id);
            if (!entry) {
                unscored++;
                continue;
            }
            await db.jobReview.upsert({
                where: { jobId: job.id },
                create: { jobId: job.id, status: 'NEW', score: entry.score, scoreReason: entry.reason },
                update: { score: entry.score, scoreReason: entry.reason },
            });
            scored++;
            scores.push(entry.score);
        }
    }

    return {
        scored,
        unscored,
        skippedAlreadyCached,
        skippedOverCap,
        avgScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
        totalPromptTokens,
        totalCompletionTokens,
        hasUsageData,
    };
}
