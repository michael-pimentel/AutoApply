import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
    findUnique: vi.fn(async () => null),
    create: vi.fn(async ({ data }: { data: { email: string } }) => ({ id: 'u1', email: data.email })),
    createSession: vi.fn(async () => 'token'),
}));

vi.mock('@/lib/db/db', () => ({ db: { user: { findUnique: mocks.findUnique, create: mocks.create } } }));
vi.mock('@/lib/auth/session', () => ({ createSession: mocks.createSession }));
vi.mock('@/lib/auth/password', () => ({
    hashPassword: vi.fn(async () => 'hash'),
    validateEmail: vi.fn(() => true),
    validatePassword: vi.fn(() => ({ valid: true, errors: [] })),
}));

const { POST } = await import('./route');

function signup() {
    return POST(new NextRequest('http://localhost/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'new@example.com', password: 'Str0ng!password' }),
    }));
}

describe('POST /api/auth/signup', () => {
    const original = process.env.SIGNUP_ENABLED;
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => {
        if (original === undefined) delete process.env.SIGNUP_ENABLED;
        else process.env.SIGNUP_ENABLED = original;
    });

    it('refuses with 403 and creates nothing when SIGNUP_ENABLED is unset', async () => {
        delete process.env.SIGNUP_ENABLED;
        const res = await signup();
        expect(res.status).toBe(403);
        expect(mocks.create).not.toHaveBeenCalled();
        expect(mocks.createSession).not.toHaveBeenCalled();
    });

    it('creates the account when SIGNUP_ENABLED=true', async () => {
        process.env.SIGNUP_ENABLED = 'true';
        const res = await signup();
        expect(res.status).toBe(201);
        expect(mocks.create).toHaveBeenCalledOnce();
    });
});
