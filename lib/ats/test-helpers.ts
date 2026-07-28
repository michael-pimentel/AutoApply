import { vi } from 'vitest';

/** Stubs global fetch to return `body` (JSON-serialized) for any request, with the given status. */
export function mockFetchOnce(body: unknown, status = 200): void {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

/** Stubs global fetch to route by URL, so multi-request adapters (SmartRecruiters) can be tested. */
export function mockFetchByUrl(handler: (url: string) => { body: unknown; status?: number }): void {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        const { body, status = 200 } = handler(url);
        return new Response(JSON.stringify(body), { status });
    }));
}
