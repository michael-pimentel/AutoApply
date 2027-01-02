/**
 * Finds company boards to poll. The public listing feeds link to thousands of postings
 * (open and closed); every Greenhouse / Lever / Ashby link names that company's board,
 * which can then be polled directly for ALL its openings, not just the listed one.
 */
import type { AtsProvider } from '@prisma/client';
import { db as defaultDb } from '../db/db';
import { humanizeToken } from '../ats/detect';

export interface BoardRef { ats: AtsProvider; token: string; name: string }

const BOARD_PATTERNS: Array<[AtsProvider, RegExp]> = [
    // /embed/job_app?token=... carries a job id, not a board, unless it also has for=<board>.
    ['GREENHOUSE', /(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_app\?(?:[^#]*&)?for=|(?!embed\/))([a-z0-9_-]+)/i],
    ['LEVER', /jobs\.lever\.co\/([^/?#]+)/i],
    ['ASHBY', /jobs\.ashbyhq\.com\/([^/?#]+)/i],
];

export function boardFromUrl(url: string): { ats: AtsProvider; token: string } | null {
    for (const [ats, re] of BOARD_PATTERNS) {
        const m = url.match(re);
        if (!m) continue;
        try { return { ats, token: decodeURIComponent(m[1]).trim() }; } catch { return null; }
    }
    return null;
}

/** Unique boards in a set of listings. Tokens are compared case-insensitively. */
export function boardsFromListings(listings: Array<{ company: string; url: string }>): BoardRef[] {
    const seen = new Map<string, BoardRef>();
    for (const l of listings) {
        const b = boardFromUrl(l.url);
        if (!b?.token) continue;
        const key = `${b.ats}:${b.token.toLowerCase()}`;
        if (!seen.has(key)) seen.set(key, { ...b, name: l.company.trim() || humanizeToken(b.token) });
    }
    return [...seen.values()];
}

/** Adds boards we don't know yet. Existing rows keep their health state (a dead board stays off). */
export async function addBoards(boards: BoardRef[], db = defaultDb): Promise<{ found: number; added: number }> {
    const known = await db.company.findMany({ where: { ats: { in: ['GREENHOUSE', 'LEVER', 'ASHBY'] } }, select: { id: true, ats: true, token: true, name: true } });
    const byKey = new Map(known.map(c => [`${c.ats}:${c.token.toLowerCase()}`, c]));
    const fresh = boards.filter(b => !byKey.has(`${b.ats}:${b.token.toLowerCase()}`));
    if (fresh.length) await db.company.createMany({ data: fresh.map(b => ({ ...b, active: true })), skipDuplicates: true });
    // "Xpengmotors" (guessed from the token) -> the real name from the feed.
    for (const b of boards) {
        const c = byKey.get(`${b.ats}:${b.token.toLowerCase()}`);
        if (c && c.name === humanizeToken(c.token) && c.name !== b.name) await db.company.update({ where: { id: c.id }, data: { name: b.name } });
    }
    return { found: boards.length, added: fresh.length };
}

/**
 * Boards switched off after repeated errors but that did work once (often "too many requests",
 * which says nothing about the board). One more real failure switches a dead one off again.
 */
export async function retryBoards(db = defaultDb): Promise<number> {
    const { count } = await db.company.updateMany({
        where: { active: false, ats: { in: ['GREENHOUSE', 'LEVER', 'ASHBY'] }, lastOkAt: { not: null }, lastPolledAt: { lt: new Date(Date.now() - 12 * 3_600_000) } },
        data: { active: true, failCount: 2 },
    });
    return count;
}
