import { describe, it, expect } from 'vitest';
import { scoreJobs, type ScoringDb } from './score-jobs';
import type { LLMProvider, ChatMessage, CompletionResult } from '../llm/providers';
import type { ScoringCandidate } from './types';

const NOW = new Date('2026-07-29T00:00:00Z');

function candidate(overrides: Partial<ScoringCandidate> & { id: string }): ScoringCandidate {
    return {
        title: 'Software Engineer, New Grad',
        companyName: 'Acme',
        descriptionText: 'Build things.',
        descriptionHtml: null,
        firstSeenAt: NOW,
        reviewScore: null,
        ...overrides,
    };
}

/** Returns a scripted response per call (by index); repeats the last one past the end. */
class ScriptedProvider implements LLMProvider {
    name = 'fake';
    calls: ChatMessage[][] = [];
    constructor(private responses: Array<Partial<CompletionResult> | string>) {}

    async complete(messages: ChatMessage[]): Promise<CompletionResult> {
        this.calls.push(messages);
        const raw = this.responses[Math.min(this.calls.length - 1, this.responses.length - 1)];
        return typeof raw === 'string' ? { content: raw } : { content: '', ...raw };
    }
}

function fakeScoringDb() {
    const writes = new Map<string, { status: string; score: number; scoreReason: string }>();
    const db: ScoringDb = {
        jobReview: {
            upsert: async ({ where, create, update }) => {
                const existing = writes.get(where.jobId);
                if (existing) writes.set(where.jobId, { ...existing, ...update });
                else writes.set(where.jobId, { ...create });
                return writes.get(where.jobId);
            },
        },
    };
    return { db, writes };
}

function scoreResponse(entries: Array<{ jobId: string; score: number; reason?: string }>): string {
    return JSON.stringify(entries.map(e => ({ jobId: e.jobId, score: e.score, reason: e.reason ?? 'fits well' })));
}

describe('scoreJobs', () => {
    it('scores a batch and writes score + reason to JobReview with status NEW', async () => {
        const candidates = [candidate({ id: 'a' }), candidate({ id: 'b' })];
        const provider = new ScriptedProvider([scoreResponse([{ jobId: 'a', score: 80 }, { jobId: 'b', score: 40 }])]);
        const { db, writes } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db });

        expect(summary.scored).toBe(2);
        expect(summary.unscored).toBe(0);
        expect(summary.avgScore).toBe(60);
        expect(writes.get('a')).toMatchObject({ status: 'NEW', score: 80, scoreReason: 'fits well' });
        expect(writes.get('b')?.score).toBe(40);
    });

    it('never re-scores a job that already has a cached score', async () => {
        const candidates = [candidate({ id: 'a', reviewScore: 55 }), candidate({ id: 'b' })];
        const provider = new ScriptedProvider([scoreResponse([{ jobId: 'b', score: 70 }])]);
        const { db, writes } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db });

        expect(summary.skippedAlreadyCached).toBe(1);
        expect(summary.scored).toBe(1);
        expect(writes.has('a')).toBe(false);
        expect(provider.calls).toHaveLength(1);
        // only job 'b' should have been sent to the LLM
        expect(provider.calls[0][1].content).not.toContain('jobId: a');
    });

    it('retries a batch once on unparseable output, then succeeds', async () => {
        const candidates = [candidate({ id: 'a' })];
        const provider = new ScriptedProvider(['not json at all', scoreResponse([{ jobId: 'a', score: 90 }])]);
        const { db, writes } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db });

        expect(provider.calls).toHaveLength(2);
        expect(summary.scored).toBe(1);
        expect(summary.unscored).toBe(0);
        expect(writes.get('a')?.score).toBe(90);
    });

    it('marks the batch unscored (not a crash) if the retry also fails to parse', async () => {
        const candidates = [candidate({ id: 'a' }), candidate({ id: 'b' })];
        const provider = new ScriptedProvider(['garbage', 'still garbage']);
        const { db, writes } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db });

        expect(provider.calls).toHaveLength(2); // exactly one retry, not infinite
        expect(summary.scored).toBe(0);
        expect(summary.unscored).toBe(2);
        expect(writes.size).toBe(0);
    });

    it('leaves an individual job unscored if the LLM response omits its jobId, without failing its batch-mates', async () => {
        const candidates = [candidate({ id: 'a' }), candidate({ id: 'b' })];
        const provider = new ScriptedProvider([scoreResponse([{ jobId: 'a', score: 65 }])]); // 'b' missing
        const { db, writes } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db });

        expect(summary.scored).toBe(1);
        expect(summary.unscored).toBe(1);
        expect(writes.has('a')).toBe(true);
        expect(writes.has('b')).toBe(false);
    });

    it('enforces the cap, scoring the newest jobs first and counting the rest as skipped', async () => {
        const candidates = [
            candidate({ id: 'old', firstSeenAt: new Date('2026-07-01') }),
            candidate({ id: 'new', firstSeenAt: new Date('2026-07-28') }),
        ];
        const provider = new ScriptedProvider([scoreResponse([{ jobId: 'new', score: 50 }])]);
        const { db, writes } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db, cap: 1 });

        expect(summary.skippedOverCap).toBe(1);
        expect(summary.scored).toBe(1);
        expect(writes.has('new')).toBe(true);
        expect(writes.has('old')).toBe(false);
    });

    it('batches in groups of 10', async () => {
        const candidates = Array.from({ length: 15 }, (_, i) => candidate({ id: `job${i}` }));
        const provider = new ScriptedProvider([
            scoreResponse(Array.from({ length: 10 }, (_, i) => ({ jobId: `job${i}`, score: 50 }))),
            scoreResponse(Array.from({ length: 5 }, (_, i) => ({ jobId: `job${i + 10}`, score: 50 }))),
        ]);
        const { db } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db });

        expect(provider.calls).toHaveLength(2);
        expect(summary.scored).toBe(15);
    });

    it('sums token usage across batches when the provider reports it', async () => {
        const candidates = [candidate({ id: 'a' })];
        const provider = new ScriptedProvider([{
            content: scoreResponse([{ jobId: 'a', score: 50 }]),
            usage: { promptTokens: 120, completionTokens: 30 },
        }]);
        const { db } = fakeScoringDb();

        const summary = await scoreJobs(candidates, 'resume text', { provider, db });

        expect(summary.hasUsageData).toBe(true);
        expect(summary.totalPromptTokens).toBe(120);
        expect(summary.totalCompletionTokens).toBe(30);
    });
});
