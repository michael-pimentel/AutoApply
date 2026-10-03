import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
    findUnique: vi.fn(async () => null),
    consumeRateLimits: vi.fn(),
}));

vi.mock('@/lib/db/db', () => ({ db: { user: { findUnique: mocks.findUnique } } }));
vi.mock('@/lib/auth/session', () => ({ createSession: vi.fn(async () => 'token') }));
vi.mock('@/lib/auth/password', () => ({ verifyPassword: vi.fn(async () => false) }));
vi.mock('@/lib/auth/rate-limit', async importOriginal => ({
    ...(await importOriginal<typeof import('@/lib/auth/rate-limit')>()),
    consumeRateLimits: mocks.consumeRateLimits,
}));

const { POST } = await import('./route');

function login() {
    return POST(new NextRequest('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.7' },
        body: JSON.stringify({ email: 'me@example.com', password: 'wrong' }),
    }));
}

describe('POST /api/auth/login rate limiting', () => {
    beforeEach(() => vi.clearAllMocks());

    it('checks per IP+email and per IP before touching the user table', async () => {
        mocks.consumeRateLimits.mockResolvedValue({ allowed: true });
        const res = await login();
        expect(res.status).toBe(401);
        const ids = mocks.consumeRateLimits.mock.calls[0][0].map((c: { id: string }) => c.id);
        expect(ids).toEqual(['203.0.113.7|me@example.com', '203.0.113.7']);
    });

    it('returns 429 without looking the user up when over the limit', async () => {
        mocks.consumeRateLimits.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 });
        const res = await login();
        expect(res.status).toBe(429);
        expect(res.headers.get('Retry-After')).toBe('300');
        expect(mocks.findUnique).not.toHaveBeenCalled();
    });
});
