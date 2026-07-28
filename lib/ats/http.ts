import type { ZodType, ZodTypeDef } from 'zod';

export const USER_AGENT = 'AutoApply-JobDiscovery/1.0 (+personal use; single-user job search tool)';

const TIMEOUT_MS = 10_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 500;

export class AtsFetchError extends Error {
    constructor(message: string, readonly cause?: unknown) {
        super(message);
        this.name = 'AtsFetchError';
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * GET a URL with a 10s timeout, retrying up to twice on 5xx responses or
 * network-level failures only -- never on 4xx, since those mean "this board
 * doesn't exist" or "bad request", not "try again".
 */
async function fetchWithRetry(url: string): Promise<Response> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

        try {
            const res = await fetch(url, {
                headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
                signal: controller.signal,
            });
            clearTimeout(timer);

            if (res.ok) return res;

            if (res.status >= 500 && attempt < MAX_RETRIES) {
                lastError = new AtsFetchError(`${url} -> HTTP ${res.status}`);
                await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
                continue;
            }

            throw new AtsFetchError(`${url} -> HTTP ${res.status}`);
        } catch (err) {
            clearTimeout(timer);
            if (err instanceof AtsFetchError) throw err;

            // Network error, DNS failure, or abort/timeout -- retryable.
            lastError = err;
            if (attempt < MAX_RETRIES) {
                await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
                continue;
            }
            throw new AtsFetchError(`${url} -> network error after ${MAX_RETRIES + 1} attempts`, err);
        }
    }

    // Unreachable, but keeps TypeScript happy about the return type.
    throw new AtsFetchError(`${url} -> exhausted retries`, lastError);
}

/**
 * GET, parse as JSON, and validate against `schema`. Throws loudly on shape drift.
 *
 * The schema param is typed `ZodType<T, ZodTypeDef, unknown>` rather than the usual
 * two-argument `ZodType<T>` because schemas using `.default(...)` (several providers'
 * do) have an *input* type that legitimately differs from their *output* type T --
 * `ZodType<T>` implicitly pins input = output, which such schemas don't satisfy.
 * This only widens that internal bookkeeping type, not any actual data.
 */
export async function fetchJson<T>(url: string, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
    const res = await fetchWithRetry(url);
    const raw: unknown = await res.json();
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
        throw new AtsFetchError(`${url} -> response did not match expected schema: ${parsed.error.message}`);
    }
    return parsed.data;
}

/** Runs `tasks` with at most `limit` running concurrently. */
export function pLimit<T>(limit: number, tasks: Array<() => Promise<T>>): Promise<T[]> {
    const results: T[] = new Array(tasks.length);
    let next = 0;

    async function worker(): Promise<void> {
        while (true) {
            const i = next++;
            if (i >= tasks.length) return;
            results[i] = await tasks[i]();
        }
    }

    const workers = Array.from({ length: Math.min(limit, tasks.length) }, () => worker());
    return Promise.all(workers).then(() => results);
}

const ENTITY_MAP: Record<string, string> = {
    '&lt;': '<',
    '&gt;': '>',
    '&amp;': '&',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
};

/** Decodes the handful of HTML entities providers actually use (Greenhouse double-encodes its HTML). */
export function decodeHtmlEntities(input: string): string {
    return input.replace(/&lt;|&gt;|&amp;|&quot;|&#39;|&apos;|&nbsp;/g, match => ENTITY_MAP[match]);
}

/** Strips tags and collapses whitespace. Not a sanitizer -- only used to derive plain-text search/display copy. */
export function htmlToText(html: string): string {
    return html
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
