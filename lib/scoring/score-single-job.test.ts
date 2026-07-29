import { describe, it, expect } from 'vitest';
import { scoreSingleJob, type SingleJobDb, type SingleJobRecord } from './score-single-job';
import type { LLMProvider, ChatMessage, CompletionResult } from '../llm/providers';

const NOW = new Date('2026-07-29T00:00:00Z');

class CountingProvider implements LLMProvider {
    name = 'fake';
    calls = 0;
    constructor(private response: string) {}
    async complete(_messages: ChatMessage[]): Promise<CompletionResult> {
        this.calls++;
        return { content: this.response };
    }
}

function fakeDb(initial: SingleJobRecord | null): { db: SingleJobDb; record: SingleJobRecord | null } {
    const state: { record: SingleJobRecord | null } = { record: initial };
    const db: SingleJobDb = {
        job: {
            findUnique: async () => state.record,
        },
        jobReview: {
            upsert: async ({ update }) => {
                if (state.record) {
                    state.record = { ...state.record, reviewScore: update.score, reviewScoreReason: update.scoreReason };
                }
                return state.record;
            },
        },
    };
    return { db, record: state.record };
}

describe('scoreSingleJob', () => {
    it('cache hit: returns the cached score with zero LLM calls', async () => {
        const { db } = fakeDb({
            id: 'a', title: 'Software Engineer', descriptionText: 'desc', descriptionHtml: null,
            firstSeenAt: NOW, companyName: 'Acme', reviewScore: 72, reviewScoreReason: 'Good fit',
        });
        const provider = new CountingProvider(JSON.stringify([{ jobId: 'a', score: 99, reason: 'should not be used' }]));

        const result = await scoreSingleJob('a', 'resume text', { provider, db });

        expect(result).toMatchObject({ found: true, cached: true, score: 72, reason: 'Good fit' });
        expect(provider.calls).toBe(0);
    });

    it('cache miss: fires exactly one LLM call and persists the result', async () => {
        const { db } = fakeDb({
            id: 'a', title: 'Software Engineer', descriptionText: 'desc', descriptionHtml: null,
            firstSeenAt: NOW, companyName: 'Acme', reviewScore: null, reviewScoreReason: null,
        });
        const provider = new CountingProvider(JSON.stringify([{ jobId: 'a', score: 85, reason: 'Strong match' }]));

        const result = await scoreSingleJob('a', 'resume text', { provider, db });

        expect(result).toMatchObject({ found: true, cached: false, score: 85, reason: 'Strong match' });
        expect(provider.calls).toBe(1);
    });

    it('a second call after a cache miss becomes a cache hit and fires no further LLM calls', async () => {
        const { db } = fakeDb({
            id: 'a', title: 'Software Engineer', descriptionText: 'desc', descriptionHtml: null,
            firstSeenAt: NOW, companyName: 'Acme', reviewScore: null, reviewScoreReason: null,
        });
        const provider = new CountingProvider(JSON.stringify([{ jobId: 'a', score: 60, reason: 'Decent' }]));

        await scoreSingleJob('a', 'resume text', { provider, db });
        const second = await scoreSingleJob('a', 'resume text', { provider, db });

        expect(second.cached).toBe(true);
        expect(second.score).toBe(60);
        expect(provider.calls).toBe(1); // still just the one call from the first invocation
    });

    it('returns found: false for a job that does not exist, without calling the LLM', async () => {
        const { db } = fakeDb(null);
        const provider = new CountingProvider('irrelevant');

        const result = await scoreSingleJob('missing', 'resume text', { provider, db });

        expect(result.found).toBe(false);
        expect(provider.calls).toBe(0);
    });

    it('returns a null score (not a throw) when the LLM response fails to parse', async () => {
        const { db } = fakeDb({
            id: 'a', title: 'Software Engineer', descriptionText: 'desc', descriptionHtml: null,
            firstSeenAt: NOW, companyName: 'Acme', reviewScore: null, reviewScoreReason: null,
        });
        const provider = new CountingProvider('not valid json');

        const result = await scoreSingleJob('a', 'resume text', { provider, db });

        expect(result.found).toBe(true);
        expect(result.score).toBeNull();
        expect(result.cached).toBe(false);
    });
});
