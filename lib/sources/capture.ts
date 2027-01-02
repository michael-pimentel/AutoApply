/**
 * Jobs from a page you have open in the built-in browser (LinkedIn, Indeed, ZipRecruiter,
 * Wellfound, Handshake...). Those sites don't allow robots, so AutoApply never visits them by
 * itself: you search there, signed in as you, and it adds what's on your screen when you ask.
 */
import { createHash } from 'node:crypto';
import type { FeedListing } from './listing-feed';

/** What electron/collect.cjs returns. It comes from a web page, so nothing in it is trusted. */
export interface PageJobs {
    url: string; title: string; heading?: string; site?: string; ld?: string[];
    cards?: Array<{ href: string; jk?: string; title: string; company?: string; location?: string; posted?: string; lines?: string[] }>;
}

interface JobSite { source: string; host: RegExp; id: (u: URL, jk?: string) => string | null; url: (id: string, u: URL) => string }
const keep = (_id: string, u: URL) => `${u.origin}${u.pathname}`;
export const JOB_SITES: JobSite[] = [
    { source: 'linkedin', host: /(^|\.)linkedin\.com$/, id: u => u.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d{6,})/)?.[1] ?? null, url: id => `https://www.linkedin.com/jobs/view/${id}/` },
    { source: 'indeed', host: /(^|\.)indeed\.com$/, id: (u, jk) => (jk ?? u.searchParams.get('jk') ?? '').match(/^[a-f0-9]{12,20}$/)?.[0] ?? null, url: id => `https://www.indeed.com/viewjob?jk=${id}` },
    { source: 'ziprecruiter', host: /(^|\.)ziprecruiter\.com$/, id: u => u.pathname.match(/\/c\/[^/]+\/Job\/[^/]+\/-in-[^/]+/i) ? u.searchParams.get('jid') ?? short(u.pathname) : null, url: (_id, u) => u.searchParams.get('jid') ? `${u.origin}${u.pathname}?jid=${u.searchParams.get('jid')}` : `${u.origin}${u.pathname}` },
    { source: 'wellfound', host: /(^|\.)wellfound\.com$/, id: u => u.pathname.match(/^\/jobs\/(\d+)/)?.[1] ?? null, url: keep },
    { source: 'handshake', host: /(^|\.)joinhandshake\.com$/, id: u => u.pathname.match(/\/(?:jobs|job-search)\/(\d+)/)?.[1] ?? null, url: (id, u) => `${u.origin}/jobs/${id}` },
    { source: 'glassdoor', host: /(^|\.)glassdoor\.com$/, id: u => /\/job-listing\//.test(u.pathname) ? u.searchParams.get('jl') ?? u.pathname.match(/JV.*?KO.*?\.htm/)?.[0] ?? null : null, url: (id, u) => `${u.origin}${u.pathname}${/^\d+$/.test(id) ? `?jl=${id}` : ''}` },
    { source: 'dice', host: /(^|\.)dice\.com$/, id: u => u.pathname.match(/\/job-detail\/([\w-]{20,})/)?.[1] ?? null, url: keep },
];
const short = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 20);
const parse = (s: string): URL | null => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
export const jobSiteOf = (url: string): JobSite | undefined => { const u = parse(url); return u ? JOB_SITES.find(s => s.host.test(u.hostname)) : undefined; };

const NOISE = /^(new|promoted|viewed|applied|saved?|hiring|actively (hiring|recruiting)|be an early applicant|early applicant|easy(ly)? apply|easy apply|quick apply|1-click apply|apply( now)?|responsive employer|be seen first|multiple locations|view job|posted.*|\d+(\.\d+)?( ?[★☆])?|\d+\+? (applicants?|days?|hours?|weeks?|months?|minutes?|connections?|alumni|school).*|.*\bago|.*with verification|\$.*|.*(a|an|per) (year|hour)|(full|part)[- ]time|contract|internship|remote|hybrid|on-?site|urgently hiring|·|•|\W+)$/i;
const PLACE = /\b[A-Z][\w.' -]+, ?(?:[A-Z]{2}|[A-Z][a-z]+(?: [A-Z][a-z]+)?)\b|\bremote\b|united states|bay area|california/i;

function levelOfTitle(title: string): FeedListing['category'] {
    return /\bintern(ship)?s?\b|\bco-?op\b/i.test(title) ? 'internship' : /new grad|early career|graduate|entry.level|junior|\bjr\b|university/i.test(title) ? 'newgrad' : null;
}

/** The structured description of a single posting, when a page carries one. */
export function postingFromLd(page: PageJobs): FeedListing | null {
    for (const text of (page.ld ?? []).slice(0, 5)) {
        try {
            const nodes = [JSON.parse(text)].flat().flatMap(n => n?.['@graph'] ?? n);
            const p = nodes.find(n => [n?.['@type']].flat().includes('JobPosting'));
            const company = typeof p?.hiringOrganization === 'string' ? p.hiringOrganization : p?.hiringOrganization?.name;
            if (!p || typeof p.title !== 'string' || typeof company !== 'string') continue;
            const locations = [p.jobLocation ?? []].flat().map((l: { address?: { addressLocality?: string; addressRegion?: string } }) => [l?.address?.addressLocality, l?.address?.addressRegion].filter(Boolean).join(', ')).filter(Boolean);
            if (p.jobLocationType === 'TELECOMMUTE') locations.push('Remote, United States');
            const posted = new Date(p.datePosted);
            return { id: '', company: company.slice(0, 120), title: p.title.slice(0, 200), url: '', locations, active: true, category: levelOfTitle(p.title), postedAt: Number.isNaN(+posted) ? null : posted, descriptionHtml: typeof p.description === 'string' ? p.description.slice(0, 60_000) : null };
        } catch { /* not valid JSON: try the next one */ }
    }
    return null;
}

/** Job cards on a search page, for the sites we know. */
export function jobsOnPage(page: PageJobs): { source: string; listings: FeedListing[] } | null {
    const site = jobSiteOf(page.url);
    if (!site) return null;
    const out = new Map<string, FeedListing>();
    for (const c of (page.cards ?? []).slice(0, 300)) {
        const u = parse(c.href);
        if (!u || !site.host.test(u.hostname)) continue;
        const id = site.id(u, c.jk);
        if (!id || out.has(id)) continue;
        // LinkedIn repeats the title for screen readers.
        const title = c.title.replace(/^(.{6,}?)\s+\1( with verification)?$/, '$1').replace(/ with verification$/, '').replace(/^full details of /i, '').slice(0, 200);
        const lines = (c.lines ?? []).filter(l => l !== title && !l.includes(title) && !NOISE.test(l));
        const location = (c.location && PLACE.test(c.location) ? c.location : lines.find(l => PLACE.test(l) && l.length < 80)) ?? '';
        const company = (c.company || lines.find(l => l !== location && l.length < 80) || '').replace(/\s*[·•|].*$/, '').replace(/\s+\d(\.\d)?\s*[★☆]?$/, '').trim();
        if (!company) continue;
        const posted = c.posted ? new Date(c.posted) : null;
        out.set(id, { id, company: company.slice(0, 120), title, url: site.url(id, u), locations: location ? [location.replace(/\s*\((on-?site|hybrid|remote)\)/i, m => (/remote/i.test(m) ? ' (Remote)' : '')).trim()] : [], postedAt: posted && !Number.isNaN(+posted) ? posted : new Date(), active: true, category: levelOfTitle(title) });
    }
    return { source: site.source, listings: [...out.values()] };
}

/** The one job a page is about: for "Fill in this page" and "Add this job". */
export function jobFromPage(page: PageJobs): FeedListing | null {
    const u = parse(page.url);
    if (!u) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|gh_src|ref$|source$|src$|trk|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
    const url = u.toString().replace(/#(?!\/).*$/, '');
    const site = jobSiteOf(page.url);
    const id = site?.id(u) ?? short(url);
    const ld = postingFromLd(page);
    if (ld) return { ...ld, id, url };
    const host = u.hostname.replace(/^(www|jobs|careers|apply|boards|job-boards)\./, '');
    const [first, ...rest] = page.title.split(/\s+[|–—-]\s+| at /).map(t => t.trim()).filter(Boolean);
    // On a form's own page the heading says "Your information", not the job.
    const step = /^(your |my |personal |contact |basic )?(information|details|questions?|application( form)?|apply( now)?|sign in|log ?in|create (an )?account|resume|profile|review)\b/i;
    const title = [page.heading, first, ...rest].find(t => t && t.length < 140 && !step.test(t)) || `Application at ${page.site || host}`;
    return { id, url, title: title.slice(0, 200), company: (page.site || rest.find(r => !/careers?|jobs?|apply/i.test(r)) || host).slice(0, 120), locations: [], postedAt: new Date(), active: true, category: levelOfTitle(title) };
}
