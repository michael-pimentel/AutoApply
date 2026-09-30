import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
    session: null as null | { userId: string },
    generate: vi.fn(async () => '{"score": 50, "missingKeywords": [], "suggestions": []}'),
}));

vi.mock('@/lib/auth/session', () => ({ getSession: vi.fn(async () => mocks.session) }));
vi.mock('@/lib/llm/llm-client', () => ({ getLLMClient: () => ({ generate: mocks.generate }) }));

const { POST } = await import('./route');

function request() {
    return new NextRequest('http://localhost/api/resumes/check', {
        method: 'POST',
        body: JSON.stringify({ jobDescription: 'jd', resumeText: 'resume' }),
    });
}

describe('POST /api/resumes/check', () => {
    it('returns 401 and never calls the LLM without a session', async () => {
        mocks.session = null;
        const res = await POST(request());
        expect(res.status).toBe(401);
        expect(mocks.generate).not.toHaveBeenCalled();
    });

    it('runs the check for a logged-in user', async () => {
        mocks.session = { userId: 'u1' };
        const res = await POST(request());
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ score: 50 });
    });
});
