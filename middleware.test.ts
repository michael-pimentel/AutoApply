import { afterEach, describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SignJWT } from 'jose';
import { middleware, isPublicPath } from './middleware';

async function run(path: string, cookie?: string) {
    const headers = cookie ? { cookie: `session=${cookie}` } : undefined;
    return middleware(new NextRequest(`http://localhost:3000${path}`, { headers }));
}

function passedThrough(res: Response): boolean {
    return res.headers.get('x-middleware-next') === '1';
}

async function sessionToken(secret = process.env.JWT_SECRET!) {
    return new SignJWT({ userId: 'u1', email: 'me@example.com' })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime('1h')
        .sign(new TextEncoder().encode(secret));
}

describe('middleware public paths', () => {
    it("treats '/' as public only on an exact match", () => {
        expect(isPublicPath('/')).toBe(true);
        expect(isPublicPath('/dashboard')).toBe(false);
        expect(isPublicPath('/api/resumes/check')).toBe(false);
    });

    it('matches public prefixes on a path-segment boundary', () => {
        expect(isPublicPath('/auth/login')).toBe(true);
        expect(isPublicPath('/api/auth/login')).toBe(true);
        expect(isPublicPath('/api/authz')).toBe(false);
        expect(isPublicPath('/auth/loginx')).toBe(false);
    });
});

describe('middleware', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('keeps the extension API off by default', async () => {
        vi.stubEnv('EXTENSION_API_ENABLED', '');
        expect((await run('/api/ext/profile')).status).toBe(404);
        expect((await run('/api/ext/resume', await sessionToken())).status).toBe(404);
    });

    it('lets the landing page through without a session', async () => {
        expect(passedThrough(await run('/'))).toBe(true);
    });

    it('redirects a protected page to login without a session', async () => {
        const res = await run('/dashboard');
        expect(res.status).toBe(307);
        expect(res.headers.get('location')).toBe('http://localhost:3000/auth/login');
    });

    it('returns 401 for a protected API route without a session', async () => {
        const res = await run('/api/resumes/check');
        expect(res.status).toBe(401);
    });

    it('lets a valid session through', async () => {
        expect(passedThrough(await run('/dashboard', await sessionToken()))).toBe(true);
    });

    it('rejects a session signed with a different key (e.g. the old hardcoded fallback)', async () => {
        const forged = await sessionToken('fallback-secret-key-change-in-production');
        const res = await run('/api/jobs/1/score', forged);
        expect(res.status).toBe(401);
    });

    it('leaves /api/ingest to its own CRON_SECRET check', async () => {
        expect(passedThrough(await run('/api/ingest'))).toBe(true);
    });

    it('leaves /api/ext/* to the route-level API token check once enabled', async () => {
        vi.stubEnv('EXTENSION_API_ENABLED', 'true');
        expect(passedThrough(await run('/api/ext/me'))).toBe(true);
        expect(passedThrough(await run('/api/ext/answer/save'))).toBe(true);
        // ...but only that tree, on a segment boundary.
        expect((await run('/api/extra')).status).toBe(401);
    });
});
