/**
 * The HS256 key for session JWTs. There is deliberately no fallback: a hardcoded
 * default would let anyone who has read this repo forge a session on any deployment
 * where the env var was forgotten. Callers read it at module load, and
 * instrumentation.ts reads it at server startup, so a missing secret fails loudly
 * before the first request instead of silently signing with a known key.
 */
export function getJwtSecret(): Uint8Array {
    const secret = process.env.JWT_SECRET;
    if (!secret || !secret.trim()) {
        throw new Error(
            'JWT_SECRET is not set. Refusing to start: sessions would be signed with a guessable key. ' +
            'Set JWT_SECRET in .env (e.g. the output of `openssl rand -base64 48`).'
        );
    }
    return new TextEncoder().encode(secret);
}
