import { describe, it, expect } from 'vitest';
import { clientIp, consumeRateLimits, tooManyRequests, type RateLimitRule, type RateLimitStore } from './rate-limit';

function memoryStore() {
    const counts = new Map<string, number>();
    const pruned: Date[] = [];
    const store: RateLimitStore = {
        async increment(key, windowStart) {
            const k = `${key}@${windowStart.toISOString()}`;
            const next = (counts.get(k) ?? 0) + 1;
            counts.set(k, next);
            return next;
        },
        async prune(olderThan) {
            pruned.push(olderThan);
        },
    };
    return { store, counts, pruned };
}

const MINUTE = 60_000;
const rule: RateLimitRule = { name: 'test', limit: 3, windowMs: 15 * MINUTE };
const windowStart = new Date('2026-10-03T12:00:00Z'); // aligned to a 15-minute boundary

describe('consumeRateLimits', () => {
    it('allows up to the limit, then blocks with the seconds left in the window', async () => {
        const { store } = memoryStore();
        const at = new Date(windowStart.getTime() + 5 * MINUTE);
        for (let i = 0; i < 3; i++) {
            expect(await consumeRateLimits([{ rule, id: 'a' }], store, at)).toEqual({ allowed: true });
        }
        expect(await consumeRateLimits([{ rule, id: 'a' }], store, at)).toEqual({ allowed: false, retryAfterSeconds: 600 });
    });

    it('starts a fresh count in the next window', async () => {
        const { store } = memoryStore();
        for (let i = 0; i < 4; i++) await consumeRateLimits([{ rule, id: 'a' }], store, windowStart);
        const nextWindow = new Date(windowStart.getTime() + 15 * MINUTE);
        expect(await consumeRateLimits([{ rule, id: 'a' }], store, nextWindow)).toEqual({ allowed: true });
    });

    it('counts ids separately and treats emails case-insensitively', async () => {
        const { store } = memoryStore();
        for (let i = 0; i < 3; i++) await consumeRateLimits([{ rule, id: 'Me@Example.com' }], store, windowStart);
        expect((await consumeRateLimits([{ rule, id: 'me@example.com ' }], store, windowStart)).allowed).toBe(false);
        expect((await consumeRateLimits([{ rule, id: 'other@example.com' }], store, windowStart)).allowed).toBe(true);
    });

    it('blocks when any one of several checks is over, and still counts the others', async () => {
        const { store, counts } = memoryStore();
        const loose: RateLimitRule = { name: 'loose', limit: 100, windowMs: 15 * MINUTE };
        for (let i = 0; i < 3; i++) await consumeRateLimits([{ rule, id: 'a' }], store, windowStart);
        const result = await consumeRateLimits([{ rule, id: 'a' }, { rule: loose, id: 'ip' }], store, windowStart);
        expect(result.allowed).toBe(false);
        expect([...counts].find(([k]) => k.startsWith('loose:'))?.[1]).toBe(1);
    });

    it('never stores the raw id in the key', async () => {
        const { store, counts } = memoryStore();
        await consumeRateLimits([{ rule, id: 'me@example.com' }], store, windowStart);
        expect([...counts.keys()].join()).not.toContain('example.com');
    });

    it('prunes old rows only when a new window starts', async () => {
        const { store, pruned } = memoryStore();
        await consumeRateLimits([{ rule, id: 'a' }], store, windowStart);
        await consumeRateLimits([{ rule, id: 'a' }], store, windowStart);
        expect(pruned).toHaveLength(1);
    });
});

describe('clientIp', () => {
    it('takes the first x-forwarded-for entry, then x-real-ip, then "unknown"', () => {
        expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
        expect(clientIp(new Headers({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
        expect(clientIp(new Headers())).toBe('unknown');
    });
});

describe('tooManyRequests', () => {
    it('is a 429 with Retry-After', async () => {
        const res = tooManyRequests(600);
        expect(res.status).toBe(429);
        expect(res.headers.get('Retry-After')).toBe('600');
        expect((await res.json()).error).toMatch(/10 minutes/);
    });
});
