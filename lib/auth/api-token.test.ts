import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

const store = vi.hoisted(() => ({
    tokens: [] as Array<{ id: string; userId: string; tokenHash: string; revokedAt: Date | null; lastUsedAt: Date | null }>,
}));

vi.mock('../db/db', () => ({
    db: {
        apiToken: {
            findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) =>
                store.tokens.find(t => t.tokenHash === where.tokenHash) ?? null),
            update: vi.fn(async ({ where, data }: { where: { id: string }; data: { lastUsedAt: Date } }) => {
                const t = store.tokens.find(x => x.id === where.id)!;
                t.lastUsedAt = data.lastUsedAt;
                return t;
            }),
        },
    },
}));

const { authenticateApiToken, bearerToken, generateApiToken, hashApiToken, withApiToken } = await import('./api-token');

function req(authorization?: string) {
    return new NextRequest('http://localhost/api/ext/me', { headers: authorization ? { authorization } : undefined });
}

function addToken(overrides: Partial<(typeof store.tokens)[number]> = {}) {
    const { rawToken, tokenHash } = generateApiToken();
    store.tokens.push({ id: `t${store.tokens.length + 1}`, userId: 'u1', tokenHash, revokedAt: null, lastUsedAt: null, ...overrides });
    return rawToken;
}

describe('generateApiToken', () => {
    it('makes a prefixed, high-entropy token whose hash is SHA-256 and whose display prefix is short', () => {
        const a = generateApiToken();
        const b = generateApiToken();
        expect(a.rawToken).toMatch(/^aa_[A-Za-z0-9_-]{43}$/);
        expect(a.rawToken).not.toBe(b.rawToken);
        expect(a.tokenHash).toBe(hashApiToken(a.rawToken));
        expect(a.tokenHash).toMatch(/^[0-9a-f]{64}$/);
        expect(a.prefix).toBe(a.rawToken.slice(0, 10));
    });
});

describe('bearerToken', () => {
    it('reads only a well-formed Bearer header', () => {
        expect(bearerToken(req('Bearer aa_abc'))).toBe('aa_abc');
        expect(bearerToken(req('bearer aa_abc'))).toBe('aa_abc');
        expect(bearerToken(req('Basic aa_abc'))).toBeNull();
        expect(bearerToken(req())).toBeNull();
    });
});

describe('authenticateApiToken', () => {
    it('resolves a valid token to its user and records lastUsedAt', async () => {
        const raw = addToken();
        const auth = await authenticateApiToken(req(`Bearer ${raw}`));
        expect(auth?.userId).toBe('u1');
        expect(store.tokens.find(t => t.id === auth!.tokenId)!.lastUsedAt).toBeInstanceOf(Date);
    });

    it('rejects revoked, unknown, malformed, and missing tokens', async () => {
        const revoked = addToken({ revokedAt: new Date() });
        expect(await authenticateApiToken(req(`Bearer ${revoked}`))).toBeNull();
        expect(await authenticateApiToken(req(`Bearer ${generateApiToken().rawToken}`))).toBeNull();
        expect(await authenticateApiToken(req('Bearer not-our-format'))).toBeNull();
        expect(await authenticateApiToken(req())).toBeNull();
    });
});

describe('withApiToken', () => {
    const handler = withApiToken(async (_request, auth) => Response.json({ userId: auth.userId }));

    it('returns 401 without a valid token and never calls the handler', async () => {
        const res = await handler(req(), undefined);
        expect(res.status).toBe(401);
    });

    it('passes the authenticated user to the handler', async () => {
        const raw = addToken({ userId: 'u9' });
        const res = await handler(req(`Bearer ${raw}`), undefined);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ userId: 'u9' });
    });
});
