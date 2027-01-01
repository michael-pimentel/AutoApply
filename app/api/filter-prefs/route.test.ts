import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { DEFAULT_FILTER_PREFS } from '@/lib/filter/defaults';
import { patternsToKeywords } from '@/lib/filter/keywords';
import { compileTitlePatterns, titleMatchesFilter } from '@/lib/filter/stage1';

const store = vi.hoisted(() => ({
    row: null as null | { userId: string; titleIncludePatterns: string[]; [key: string]: unknown },
    upserts: 0,
}));

vi.mock('@/lib/auth/session', () => ({
    getSession: vi.fn(async () => ({ userId: 'u1', email: 'me@example.com', expiresAt: new Date() })),
}));

vi.mock('@/lib/db/db', () => ({
    db: {
        userFilterPrefs: {
            findUnique: vi.fn(async () => (store.row ? { titleIncludePatterns: store.row.titleIncludePatterns } : null)),
            upsert: vi.fn(async ({ create, update }: { create: typeof store.row; update: Record<string, unknown> }) => {
                store.upserts++;
                store.row = store.row ? { ...store.row, ...update } : { ...create! };
                return store.row;
            }),
        },
    },
}));

const { PATCH } = await import('./route');

const INTERN_PATTERN = '\\bintern(?!al\\b|ational)';

/** Exactly what TriageInterface does with the keyword box on Save. */
async function saveKeywordBox(text: string) {
    const keywords = text.split(',').map(k => k.trim()).filter(Boolean);
    const res = await PATCH(new NextRequest('http://localhost/api/filter-prefs', {
        method: 'PATCH',
        body: JSON.stringify({ keywords }),
    }));
    expect(res.status).toBe(200);
    return res.json();
}

/** Exactly what the triage page puts in the keyword box on load. */
function keywordBoxOnLoad(): string {
    return patternsToKeywords(store.row!.titleIncludePatterns).join(', ');
}

beforeEach(() => {
    store.row = null;
    store.upserts = 0;
});

describe('PATCH /api/filter-prefs keyword round trip', () => {
    it('is idempotent: node.js and the default intern pattern survive 5 load/save round trips', async () => {
        // First save, with no prefs row yet (exercises the upsert create path): the
        // default keywords as the page would show them, plus a user-added "node.js".
        const initial = patternsToKeywords(DEFAULT_FILTER_PREFS.titleIncludePatterns).join(', ') + ', node.js';
        await saveKeywordBox(initial);
        const afterFirstSave = [...store.row!.titleIncludePatterns];

        expect(afterFirstSave).toContain('node\\.js');
        expect(afterFirstSave).toContain(INTERN_PATTERN);

        for (let i = 0; i < 5; i++) {
            await saveKeywordBox(keywordBoxOnLoad());
            expect(store.row!.titleIncludePatterns).toEqual(afterFirstSave);
        }

        expect(store.upserts).toBe(6);
        expect(keywordBoxOnLoad()).toContain('node.js');
        expect(keywordBoxOnLoad()).not.toContain('node\\');

        const compiled = compileTitlePatterns({
            titleIncludePatterns: store.row!.titleIncludePatterns,
            titleExcludePatterns: DEFAULT_FILTER_PREFS.titleExcludePatterns,
            excludeSeniorityPatterns: DEFAULT_FILTER_PREFS.excludeSeniorityPatterns,
        });
        expect(titleMatchesFilter('Summer 2027 Internship - Software Engineer', compiled)).toBe(true);
        expect(titleMatchesFilter('Backend Engineer (Node.js)', compiled)).toBe(true);
        expect(titleMatchesFilter('International Tax Manager', compiled)).toBe(false);
    });

    it('creates the prefs row from defaults when none exists (upsert, not update)', async () => {
        await saveKeywordBox('software engineer');
        expect(store.row).toMatchObject({
            userId: 'u1',
            titleIncludePatterns: ['software engineer'],
            titleExcludePatterns: DEFAULT_FILTER_PREFS.titleExcludePatterns,
            usOnly: true,
        });
    });

    it('rejects an empty keyword list', async () => {
        const res = await PATCH(new NextRequest('http://localhost/api/filter-prefs', {
            method: 'PATCH',
            body: JSON.stringify({ keywords: [' ', ''] }),
        }));
        expect(res.status).toBe(400);
    });
});
