import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { hashApiToken } from '@/lib/auth/api-token';

const mocks = vi.hoisted(() => ({
    session: { userId: 'u1' } as null | { userId: string },
    rows: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/auth/session', () => ({ getSession: vi.fn(async () => mocks.session) }));

vi.mock('@/lib/db/db', () => ({
    db: {
        apiToken: {
            create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
                const row: Record<string, unknown> = { id: `t${mocks.rows.length + 1}`, createdAt: new Date(), lastUsedAt: null, revokedAt: null, ...data };
                mocks.rows.push(row);
                const { tokenHash: _omit, userId: _u, ...publicFields } = row;
                return publicFields;
            }),
            findMany: vi.fn(async ({ where }: { where: { userId: string } }) =>
                mocks.rows.filter(r => r.userId === where.userId).map(({ tokenHash: _omit, userId: _u, ...rest }) => rest)),
            updateMany: vi.fn(async ({ where, data }: { where: { id: string; userId: string; revokedAt: null }; data: { revokedAt: Date } }) => {
                const hits = mocks.rows.filter(r => r.id === where.id && r.userId === where.userId && r.revokedAt === null);
                hits.forEach(r => { r.revokedAt = data.revokedAt; });
                return { count: hits.length };
            }),
        },
    },
}));

const { GET, POST } = await import('./route');
const { DELETE } = await import('./[id]/route');

beforeEach(() => {
    mocks.session = { userId: 'u1' };
    mocks.rows = [];
});

function post(body: unknown) {
    return POST(new NextRequest('http://localhost/api/api-tokens', { method: 'POST', body: JSON.stringify(body) }));
}

function del(id: string) {
    return DELETE(new NextRequest(`http://localhost/api/api-tokens/${id}`, { method: 'DELETE' }), { params: Promise.resolve({ id }) });
}

describe('/api/api-tokens', () => {
    it('returns the raw token once and stores only its hash', async () => {
        const res = await post({ name: 'Laptop' });
        expect(res.status).toBe(201);
        const { rawToken, token } = await res.json();

        expect(rawToken).toMatch(/^aa_/);
        expect(token).toMatchObject({ name: 'Laptop', prefix: rawToken.slice(0, 10) });
        expect(token).not.toHaveProperty('tokenHash');
        expect(mocks.rows[0].tokenHash).toBe(hashApiToken(rawToken));
        expect(JSON.stringify(mocks.rows)).not.toContain(rawToken);
    });

    it('never includes hashes or raw tokens in the list', async () => {
        await post({});
        const body = await (await GET()).json();
        expect(body.tokens).toHaveLength(1);
        expect(body.tokens[0]).not.toHaveProperty('tokenHash');
        expect(body.tokens[0].name).toBe('Browser extension');
    });

    it('revokes only the caller\'s own token', async () => {
        await post({ name: 'mine' });
        mocks.rows.push({ id: 'other', userId: 'u2', name: 'theirs', revokedAt: null });

        expect((await del('other')).status).toBe(404);
        expect(mocks.rows.find(r => r.id === 'other')!.revokedAt).toBeNull();

        expect((await del('t1')).status).toBe(200);
        expect(mocks.rows.find(r => r.id === 't1')!.revokedAt).toBeInstanceOf(Date);
        expect((await del('t1')).status).toBe(404); // already revoked
    });

    it('requires a session for every method', async () => {
        mocks.session = null;
        expect((await post({})).status).toBe(401);
        expect((await GET()).status).toBe(401);
        expect((await del('t1')).status).toBe(401);
    });
});
