import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
    deferred: [] as Array<() => Promise<void>>,
    findUnique: vi.fn(),
    update: vi.fn(async () => ({})),
    send: vi.fn(async () => {}),
}));

vi.mock('next/server', async importOriginal => ({
    ...(await importOriginal<typeof import('next/server')>()),
    // Capture after() callbacks so the test can run them once the response exists.
    after: (fn: () => Promise<void>) => { mocks.deferred.push(fn); },
}));
vi.mock('@/lib/db/db', () => ({ db: { user: { findUnique: mocks.findUnique, update: mocks.update } } }));
vi.mock('@/lib/auth/email', () => ({ sendPasswordResetEmail: mocks.send }));
vi.mock('@/lib/auth/rate-limit', async importOriginal => ({
    ...(await importOriginal<typeof import('@/lib/auth/rate-limit')>()),
    consumeRateLimits: vi.fn(async () => ({ allowed: true })),
}));

const { POST } = await import('./route');

async function forgot(email: string) {
    const res = await POST(new NextRequest('http://localhost/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
    }));
    const body = await res.json();
    for (const fn of mocks.deferred.splice(0)) await fn();
    return { status: res.status, body };
}

describe('POST /api/auth/forgot-password', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.deferred.length = 0;
    });

    it('answers a registered and an unregistered email identically', async () => {
        mocks.findUnique.mockResolvedValueOnce({ id: 'u1', email: 'me@example.com' });
        const registered = await forgot('me@example.com');
        mocks.findUnique.mockResolvedValueOnce(null);
        const unregistered = await forgot('nobody@example.com');

        expect(registered).toEqual(unregistered);
        expect(registered.status).toBe(200);
        expect(mocks.send).toHaveBeenCalledOnce();
    });

    it('does not reveal an email-sending failure', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.findUnique.mockResolvedValueOnce({ id: 'u1', email: 'me@example.com' });
        mocks.send.mockRejectedValueOnce(new Error('Resend API error: domain not verified'));

        const result = await forgot('me@example.com');

        expect(result.status).toBe(200);
        expect(JSON.stringify(result.body)).not.toMatch(/Resend|domain/);
        expect(consoleError).toHaveBeenCalled();
        consoleError.mockRestore();
    });
});
