import { randomBytes, createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db as defaultDb } from '../db/db';

// Bearer tokens for the browser extension. Same scheme as password-reset tokens: the
// raw token leaves the server exactly once (in the generate response) and only its
// SHA-256 hash is stored, so a database leak doesn't leak usable tokens.

const TOKEN_PREFIX = 'aa_';
const DISPLAY_PREFIX_LENGTH = 10; // "aa_" + 7 chars -- enough to tell tokens apart, useless to an attacker

export function generateApiToken(): { rawToken: string; tokenHash: string; prefix: string } {
    const rawToken = TOKEN_PREFIX + randomBytes(32).toString('base64url');
    return { rawToken, tokenHash: hashApiToken(rawToken), prefix: rawToken.slice(0, DISPLAY_PREFIX_LENGTH) };
}

export function hashApiToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
}

/** The raw token from an `Authorization: Bearer <token>` header, or null. */
export function bearerToken(request: Pick<NextRequest, 'headers'>): string | null {
    const header = request.headers.get('authorization');
    const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
    return match ? match[1] : null;
}

export interface ApiTokenDb {
    apiToken: {
        findUnique(args: { where: { tokenHash: string }; select: { id: true; userId: true; revokedAt: true } }):
            Promise<{ id: string; userId: string; revokedAt: Date | null } | null>;
        update(args: { where: { id: string }; data: { lastUsedAt: Date } }): Promise<unknown>;
    };
}

/** Resolves a request's bearer token to its owner, or null if missing, unknown, or revoked. */
export async function authenticateApiToken(
    request: Pick<NextRequest, 'headers'>,
    db: ApiTokenDb = defaultDb as unknown as ApiTokenDb
): Promise<{ userId: string; tokenId: string } | null> {
    const raw = bearerToken(request);
    if (!raw || !raw.startsWith(TOKEN_PREFIX)) return null;

    const token = await db.apiToken.findUnique({
        where: { tokenHash: hashApiToken(raw) },
        select: { id: true, userId: true, revokedAt: true },
    });
    if (!token || token.revokedAt) return null;

    await db.apiToken.update({ where: { id: token.id }, data: { lastUsedAt: new Date() } });
    return { userId: token.userId, tokenId: token.id };
}

export interface ApiTokenAuth {
    userId: string;
    tokenId: string;
}

/**
 * Wraps an /api/ext/* route handler: 401 unless the request carries a valid,
 * unrevoked extension token. (Next middleware runs on the edge runtime, which can't
 * query Postgres through Prisma, so the token check has to live here in the route.)
 */
export function withApiToken<Ctx>(
    handler: (request: NextRequest, auth: ApiTokenAuth, ctx: Ctx) => Promise<Response>
): (request: NextRequest, ctx: Ctx) => Promise<Response> {
    return async (request, ctx) => {
        const auth = await authenticateApiToken(request);
        if (!auth) {
            return NextResponse.json({ error: 'Invalid or missing API token' }, { status: 401 });
        }
        return handler(request, auth, ctx);
    };
}
