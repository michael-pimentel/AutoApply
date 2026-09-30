import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
    bank: new Map<string, { answer: string; updatedAt: Date }>(),
    llmReply: '{"answer": "I enjoy building payments systems.", "needsInput": false}',
    complete: null as null | ReturnType<typeof import('vitest').vi.fn>,
    saved: [] as Array<{ userId: string; normalizedKey: string; questionText: string; answer: string }>,
}));

// Authenticated as u1; token validation itself is covered in lib/auth/api-token.test.ts.
vi.mock('@/lib/auth/api-token', () => ({
    withApiToken: (handler: (req: NextRequest, auth: { userId: string; tokenId: string }, ctx: unknown) => Promise<Response>) =>
        (req: NextRequest, ctx: unknown) => handler(req, { userId: 'u1', tokenId: 't1' }, ctx),
}));

vi.mock('@/lib/db/db', () => ({
    db: {
        answerBank: {
            findUnique: vi.fn(async ({ where }: { where: { userId_normalizedKey: { normalizedKey: string } } }) =>
                mocks.bank.get(where.userId_normalizedKey.normalizedKey) ?? null),
            upsert: vi.fn((args: { create: (typeof mocks.saved)[number] }) => args),
        },
        userProfile: { findUnique: vi.fn(async () => ({ firstName: 'Ann', gender: 'Female' })) },
        job: {
            findUnique: vi.fn(async () => null),
            findFirst: vi.fn(async () => ({ id: 'j1', title: 'SWE Intern', descriptionText: 'Payments.', company: { name: 'Stripe' } })),
        },
        $transaction: vi.fn(async (ops: Array<{ create: (typeof mocks.saved)[number] }>) => {
            for (const op of ops) mocks.saved.push(op.create);
            return ops;
        }),
    },
}));

vi.mock('@/lib/scoring/get-resume-text', () => ({ getResumeText: vi.fn(async () => 'Resume text') }));

vi.mock('@/lib/llm/providers', () => ({
    getLLMProvider: () => {
        mocks.complete = vi.fn(async () => ({ content: mocks.llmReply }));
        return { name: 'fake', complete: mocks.complete };
    },
}));

const { POST: answer } = await import('./route');
const { POST: save } = await import('./save/route');

function call(handler: typeof answer, body: unknown) {
    return handler(new NextRequest('http://localhost/api/ext/x', { method: 'POST', body: JSON.stringify(body) }), undefined);
}

beforeEach(() => {
    mocks.bank.clear();
    mocks.saved = [];
    mocks.complete = null;
});

describe('POST /api/ext/answer', () => {
    it('drafts with the LLM and resolves the job from the page URL', async () => {
        const res = await call(answer, {
            question: 'Why do you want to work here?',
            jobUrl: 'https://job-boards.greenhouse.io/stripe/jobs/123',
            fieldType: 'textarea',
        });
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            source: 'llm',
            answer: 'I enjoy building payments systems.',
            job: { id: 'j1', title: 'SWE Intern', company: 'Stripe' },
        });
    });

    it('prefers a saved bank answer over the LLM', async () => {
        mocks.bank.set('why do you want to work here', { answer: 'Saved answer', updatedAt: new Date('2026-09-01T00:00:00Z') });
        const body = await (await call(answer, { question: 'Why do you want to work here? *' })).json();
        expect(body).toMatchObject({ source: 'bank', answer: 'Saved answer' });
        expect(mocks.complete).toBeNull(); // provider never even constructed
    });

    it('answers EEO questions from the profile, never the LLM', async () => {
        const body = await (await call(answer, { question: 'Gender', fieldType: 'select', options: ['Male', 'Female', 'Decline to self-identify'] })).json();
        expect(body).toMatchObject({ source: 'profile', answer: 'Female' });
        expect(mocks.complete).toBeNull();
    });

    it('rejects a malformed request', async () => {
        expect((await call(answer, { question: '' })).status).toBe(400);
        expect((await call(answer, { question: 'q', jobUrl: 'not a url' })).status).toBe(400);
    });
});

describe('POST /api/ext/answer/save', () => {
    it('upserts submitted answers by normalized question and skips EEO, consent, and blanks', async () => {
        const res = await call(save, {
            answers: [
                { question: 'Why Stripe? *', answer: '  Payments.  ' },
                { question: 'Gender', answer: 'Female' },
                { question: 'I consent to data processing', answer: 'Yes' },
                { question: 'Portfolio', answer: '   ' },
                { question: 'why stripe', answer: 'Payments, v2.' },
            ],
        });
        expect(res.status).toBe(200);
        const body = await res.json();

        expect(body.saved).toBe(1);
        expect(mocks.saved).toEqual([
            { userId: 'u1', normalizedKey: 'why stripe', questionText: 'why stripe', answer: 'Payments, v2.' },
        ]);
        expect(body.skipped).toEqual([
            { question: 'Gender', reason: 'eeo' },
            { question: 'I consent to data processing', reason: 'consent' },
            { question: 'Portfolio', reason: 'empty' },
            { question: 'Why Stripe? *', reason: 'duplicate' },
        ]);
    });

    it('accepts a single {question, answer} pair', async () => {
        const body = await (await call(save, { question: 'Favorite language?', answer: 'Go' })).json();
        expect(body).toEqual({ saved: 1, skipped: [] });
    });
});
