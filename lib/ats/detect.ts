import type { AtsProvider } from '@prisma/client';

export interface DetectedCompany {
    ats: AtsProvider;
    token: string;
}

// Order matters only in that each pattern must not accidentally match another
// provider's URL. The Greenhouse pattern excludes `/embed/job_app` on purpose:
// that shape's "token" query param is a numeric *job* id, not a board slug
// (verified against live SimplifyJobs README data on 2026-07-28 -- e.g.
// "boards.greenhouse.io/embed/job_app?token=7975026" is not a usable board).
const PATTERNS: Array<{ ats: AtsProvider; regex: RegExp }> = [
    { ats: 'GREENHOUSE', regex: /(?:job-boards|boards)\.greenhouse\.io\/(?!embed\/)([a-zA-Z0-9_-]+)/ },
    { ats: 'LEVER', regex: /jobs\.lever\.co\/([a-zA-Z0-9._-]+)/ },
    { ats: 'ASHBY', regex: /jobs\.ashbyhq\.com\/([a-zA-Z0-9._-]+)/ },
    { ats: 'SMARTRECRUITERS', regex: /jobs\.smartrecruiters\.com\/([a-zA-Z0-9._-]+)/ },
    { ats: 'RECRUITEE', regex: /([a-zA-Z0-9-]+)\.recruitee\.com/ },
];

/** Extracts (provider, board token) from any URL that mentions one of the five ATS hosts. */
export function detectAtsFromUrl(url: string): DetectedCompany | null {
    for (const { ats, regex } of PATTERNS) {
        const match = url.match(regex);
        if (match) return { ats, token: match[1] };
    }
    return null;
}

/** Extracts every (provider, token) pair found in a block of text (e.g. a whole README). */
export function detectAllAtsInText(text: string): DetectedCompany[] {
    const found: DetectedCompany[] = [];
    for (const { ats, regex } of PATTERNS) {
        const global = new RegExp(regex.source, 'g');
        for (const match of text.matchAll(global)) {
            found.push({ ats, token: match[1] });
        }
    }
    return found;
}

/** Turns a board token like "the-wonderful-company" into "The Wonderful Company" for a default display name. */
export function humanizeToken(token: string): string {
    return token
        .replace(/[-_.]+/g, ' ')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .split(' ')
        .filter(Boolean)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}
