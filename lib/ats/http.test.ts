import { describe, it, expect, afterEach, vi } from 'vitest';
import { z } from 'zod';
import { fetchJson, pLimit, decodeHtmlEntities, htmlToText, AtsFetchError } from './http';

afterEach(() => vi.unstubAllGlobals());

const Schema = z.object({ ok: z.boolean() });

describe('fetchJson retry behavior', () => {
    it('retries on 5xx and succeeds once the server recovers', async () => {
        let calls = 0;
        vi.stubGlobal('fetch', vi.fn(async () => {
            calls += 1;
            if (calls < 2) return new Response('error', { status: 503 });
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }));
        const result = await fetchJson('https://example.test', Schema);
        expect(result).toEqual({ ok: true });
        expect(calls).toBe(2);
    });

    it('gives up after 2 retries (3 total attempts) on persistent 5xx', async () => {
        let calls = 0;
        vi.stubGlobal('fetch', vi.fn(async () => {
            calls += 1;
            return new Response('error', { status: 500 });
        }));
        await expect(fetchJson('https://example.test', Schema)).rejects.toThrow(AtsFetchError);
        expect(calls).toBe(3);
    });

    it('does not retry on 4xx -- fails immediately', async () => {
        let calls = 0;
        vi.stubGlobal('fetch', vi.fn(async () => {
            calls += 1;
            return new Response('not found', { status: 404 });
        }));
        await expect(fetchJson('https://example.test', Schema)).rejects.toThrow(AtsFetchError);
        expect(calls).toBe(1);
    });

    it('retries on network errors', async () => {
        let calls = 0;
        vi.stubGlobal('fetch', vi.fn(async () => {
            calls += 1;
            if (calls < 2) throw new TypeError('network error');
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }));
        const result = await fetchJson('https://example.test', Schema);
        expect(result).toEqual({ ok: true });
    });

    it('throws when the payload does not match the schema', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: 'not a boolean' }), { status: 200 })));
        await expect(fetchJson('https://example.test', Schema)).rejects.toThrow(AtsFetchError);
    });
});

describe('pLimit', () => {
    it('never runs more than `limit` tasks concurrently', async () => {
        let active = 0;
        let maxActive = 0;
        const tasks = Array.from({ length: 10 }, () => async () => {
            active += 1;
            maxActive = Math.max(maxActive, active);
            await new Promise(r => setTimeout(r, 5));
            active -= 1;
            return active;
        });
        await pLimit(3, tasks);
        expect(maxActive).toBeLessThanOrEqual(3);
    });

    it('preserves result order regardless of completion order', async () => {
        const tasks = [10, 5, 1].map(delay => async () => {
            await new Promise(r => setTimeout(r, delay));
            return delay;
        });
        const results = await pLimit(3, tasks);
        expect(results).toEqual([10, 5, 1]);
    });
});

describe('html helpers', () => {
    it('decodes the entities Greenhouse actually emits', () => {
        expect(decodeHtmlEntities('&lt;p&gt;Tom &amp; Jerry&#39;s&lt;/p&gt;')).toBe("<p>Tom & Jerry's</p>");
    });

    it('strips tags and collapses whitespace', () => {
        expect(htmlToText('<p>Hello   <b>world</b></p>\n\n<p>Again</p>')).toBe('Hello world Again');
    });
});
