import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { db as defaultDb } from '../db/db';

// Fixed-window attempt limits for the unauthenticated auth endpoints. Counters live in
// Postgres (the RateLimit table), not in memory: on serverless every instance has its
// own memory, so an in-process counter would reset on each cold start and never be
// shared between concurrent instances.

export interface RateLimitRule {
    name: string;
    limit: number;
    windowMs: number;
}

const MINUTE = 60 * 1000;

export const RULES = {
    loginPerIpAndEmail: { name: 'login:ip+email', limit: 5, windowMs: 15 * MINUTE },
    loginPerIp: { name: 'login:ip', limit: 20, windowMs: 15 * MINUTE },
    forgotPerEmail: { name: 'forgot:email', limit: 3, windowMs: 60 * MINUTE },
    forgotPerIp: { name: 'forgot:ip', limit: 10, windowMs: 60 * MINUTE },
} satisfies Record<string, RateLimitRule>;

/** Rows older than this are deleted when a new window starts. Longer than any rule's window. */
const PRUNE_AFTER_MS = 24 * 60 * MINUTE;

export interface RateLimitStore {
    /** Atomically adds one attempt to (key, windowStart) and returns the new count. */
    increment(key: string, windowStart: Date): Promise<number>;
    prune(olderThan: Date): Promise<void>;
}

export const prismaRateLimitStore: RateLimitStore = {
    async increment(key, windowStart) {
        // One statement, so two concurrent requests can't both read the old count.
        const rows = await defaultDb.$queryRaw<Array<{ count: number }>>`
            INSERT INTO "RateLimit" ("key", "windowStart", "count")
            VALUES (${key}, ${windowStart}, 1)
            ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimit"."count" + 1
            RETURNING "count"
        `;
        return Number(rows[0].count);
    },
    async prune(olderThan) {
        await defaultDb.rateLimit.deleteMany({ where: { windowStart: { lt: olderThan } } });
    },
};

/** The client IP. On Vercel, x-forwarded-for is set by the edge network (client values are overwritten). */
export function clientIp(headers: Pick<Headers, 'get'>): string {
    const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    return forwarded || headers.get('x-real-ip')?.trim() || 'unknown';
}

/** Hashed so the table never holds raw emails/IPs, and so attacker-supplied strings have a fixed length. */
function bucketKey(rule: RateLimitRule, id: string): string {
    return `${rule.name}:${createHash('sha256').update(id.trim().toLowerCase()).digest('hex').slice(0, 32)}`;
}

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Records one attempt against every (rule, id) pair and reports whether any of them is
 * over its limit. Every check is counted even when an earlier one is already over, so
 * the per-IP count stays accurate while a per-email bucket is blocking.
 */
export async function consumeRateLimits(
    checks: Array<{ rule: RateLimitRule; id: string }>,
    store: RateLimitStore = prismaRateLimitStore,
    now: Date = new Date()
): Promise<RateLimitResult> {
    let retryAfterSeconds = 0;
    let startedNewWindow = false;

    for (const { rule, id } of checks) {
        const windowStartMs = Math.floor(now.getTime() / rule.windowMs) * rule.windowMs;
        const count = await store.increment(bucketKey(rule, id), new Date(windowStartMs));
        if (count === 1) startedNewWindow = true;
        if (count > rule.limit) {
            const secondsLeft = Math.ceil((windowStartMs + rule.windowMs - now.getTime()) / 1000);
            retryAfterSeconds = Math.max(retryAfterSeconds, secondsLeft);
        }
    }

    if (startedNewWindow) await store.prune(new Date(now.getTime() - PRUNE_AFTER_MS));

    return retryAfterSeconds > 0 ? { allowed: false, retryAfterSeconds } : { allowed: true };
}

/** The 429 response for a blocked request. */
export function tooManyRequests(retryAfterSeconds: number): NextResponse {
    const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    return NextResponse.json(
        { error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
    );
}
