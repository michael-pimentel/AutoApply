/**
 * Rules for the three systems with one-page forms (generic.ts handles every other site): where the form lives, and
 * what "you submitted it" / "job closed" look like. Nothing here or in run.ts submits.
 * Field filling itself is generic (extract.ts + fill.ts).
 */
import type { Frame, Page } from 'playwright-core';

export type SiteKind = 'GREENHOUSE' | 'LEVER' | 'ASHBY';


export interface Site {
    kind: SiteKind | 'OTHER';
    /** URL that shows the application form for a job link. */
    formUrl(url: string): string;
    /** Only used to tell whether the form is still on screen. Never clicked. */
    submitSelector: string;
    success: RegExp;
    successUrl?: RegExp;
    closed: RegExp;
}

export const SITES: Record<SiteKind, Site> = {
    GREENHOUSE: {
        kind: 'GREENHOUSE',
        formUrl(url) {
            const u = new URL(url);
            const ghJid = u.searchParams.get('gh_jid');
            if (ghJid && !/greenhouse\.io$/.test(u.hostname)) return `https://boards.greenhouse.io/embed/job_app?token=${ghJid}`;
            return url;
        },
        submitSelector: 'button:has-text("Submit application"), button:has-text("Submit Application"), #submit_app, input[type="submit"][value*="Submit"], button[type="submit"]',
        success: /thank you for applying|application (has been )?(submitted|received)|we('ve| have) received your application|thanks for applying/i,
        successUrl: /\/confirmation|\/thank/i,
        closed: /no longer (open|accepting|available)|job you are looking for|can.?t find (that|this) (page|job)|page not found|position has been filled/i,
    },
    LEVER: {
        kind: 'LEVER',
        formUrl(url) {
            const u = new URL(url);
            u.search = '';
            return /\/apply\/?$/.test(u.pathname) ? u.toString() : `${u.toString().replace(/\/$/, '')}/apply`;
        },
        submitSelector: '#btn-submit, button:has-text("Submit application"), button[type="submit"]',
        success: /application submitted|thanks for applying|thank you for (your application|applying)/i,
        successUrl: /\/thanks/i,
        closed: /couldn.?t find anything here|no longer accepting|posting (has been )?closed|page not found/i,
    },
    ASHBY: {
        kind: 'ASHBY',
        formUrl(url) {
            const u = new URL(url);
            u.search = '';
            const path = u.pathname.replace(/\/$/, '');
            return /\/application$/.test(path) ? u.toString() : `${u.origin}${path}/application`;
        },
        submitSelector: 'button:has-text("Submit Application"), button:has-text("Submit application"), button[type="submit"]',
        success: /thanks for applying|application (was )?(successfully )?submitted|we.?ve received your application/i,
        closed: /job not found|no longer (accepting|available|open)|position (has been )?(filled|closed)/i,
    },
};

export function siteFor(applyAts: string | null | undefined): Site | null {
    return applyAts && applyAts in SITES ? SITES[applyAts as SiteKind] : null;
}

/** Greenhouse pages on company sites embed the form in an iframe; return the frame that holds it. */
export async function formSurface(page: Page): Promise<Page | Frame> {
    const iframe = page.frames().find(f => /greenhouse\.io\/embed\/job_app|grnhse/i.test(f.url()));
    return iframe ?? page;
}

async function visibleText(s: Page | Frame): Promise<string> {
    return (await s.locator('body').innerText({ timeout: 3000 }).catch(() => '')).slice(0, 20000);
}

export async function isClosed(page: Page, site: Site): Promise<boolean> {
    const s = await formSurface(page);
    const text = await visibleText(s);
    const inputs = await s.locator('input, textarea').count().catch(() => 0);
    return inputs < 3 && site.closed.test(text);
}
