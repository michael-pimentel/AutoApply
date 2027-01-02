/**
 * Searches job systems that have a public feed, looking for early-career software jobs in
 * California first: every Workday employer we know of, Amazon, Workable, Himalayas (remote),
 * Y Combinator startups and Built In SF/LA. LinkedIn, Indeed, ZipRecruiter, Wellfound and
 * Handshake don't allow this; jobs from those are added from pages you open in the app's
 * browser (lib/sources/capture.ts).
 */
import { db as defaultDb } from '../db/db';
import { USER_AGENT, decodeHtmlEntities, htmlToText, pLimit } from '../ats/http';
import type { FeedListing } from './listing-feed';
import { isTechTitle } from '../filter/relevance';
import { WORKDAY_SITES } from './workday-sites';

const TIMEOUT_MS = 15_000;
const DAY = 86_400_000;
const INTERN = /\bintern(ship)?s?\b|\bco-?op\b/i;
const NEW_GRAD = /new\s*(college\s*)?grad|early[\s-]career|entry[\s-]level|university grad|\bjunior\b/i;

const categoryOf = (title: string): FeedListing['category'] => (INTERN.test(title) ? 'internship' : NEW_GRAD.test(title) ? 'newgrad' : null);

async function request(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
        const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...init.headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (res.status === 429 && attempt < 2) { await new Promise(r => setTimeout(r, 4000 * (attempt + 1))); continue; }
        if (!res.ok) throw new Error(`${new URL(url).hostname}: HTTP ${res.status}`);
        return res;
    }
}

// ---------------------------------------------------------------------------- Workday

const STATE = '(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[DLNA]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY])';

/** Workday writes places many ways ("US, CA, Santa Clara", "2 Locations" + "/job/US-CA-Santa-Clara/"). */
export function workdayLocation(text: string | undefined, path: string): string {
    const many = !text || /^\d+ locations?$/i.test(text.trim());
    const raw = many ? decodeURIComponent(path.split('/')[2] ?? '').replace(/-+/g, ' ') : text!;
    const t = raw.replace(/\s+/g, ' ').trim();
    const front = t.match(new RegExp(`^(?:US|USA|United States)[ ,-]+${STATE}[ ,-]+(.+)$`)) ?? t.match(new RegExp(`^${STATE}[ ,-]+([A-Z].+)$`));
    if (front) return `${front[2].replace(/^[ ,-]+/, '')}, ${front[1]}`;
    const back = t.match(new RegExp(`^([A-Za-z .]+?)[ ,-]+${STATE}(?:[ ,-]+(?:US|USA|United States).*)?$`));
    if (back) return `${back[1].trim()}, ${back[2]}`;
    return t;
}

export function workdayPosted(text: string | undefined, now = Date.now()): Date | null {
    if (!text) return null;
    if (/today/i.test(text)) return new Date(now);
    if (/yesterday/i.test(text)) return new Date(now - DAY);
    const days = text.match(/(\d+)\+? days/i);
    return days ? new Date(now - Number(days[1]) * DAY) : null;
}

export interface WorkdaySite { host: string; site: string; company: string }
export function workdaySite(url: string): { host: string; site: string } | null {
    const m = url.match(/^https:\/\/([a-z0-9-]+\.wd\d+\.myworkdayjobs\.com)\/(?:wday\/cxs\/[^/]+\/)?(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)/);
    return m && m[2] !== 'wday' ? { host: m[1], site: m[2] } : null;
}

const WORKDAY_SEARCHES = ['software engineer intern', 'software engineer new grad', 'software engineer california', 'data analyst entry level'];

async function searchWorkday(s: WorkdaySite): Promise<FeedListing[]> {
    const out = new Map<string, FeedListing>();
    for (const searchText of WORKDAY_SEARCHES) {
        const res = await request(`https://${s.host}/wday/cxs/${s.host.split('.')[0]}/${s.site}/jobs`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText }),
        });
        const data = await res.json() as { total?: number; jobPostings?: Array<{ title?: string; externalPath?: string; locationsText?: string; postedOn?: string }> };
        for (const j of data.jobPostings ?? []) {
            if (!j.title || !j.externalPath || !isTechTitle(j.title)) continue;
            out.set(j.externalPath, {
                id: `${s.host.split('.')[0]}:${j.externalPath.split('_').pop()}`, company: s.company, title: j.title, url: `https://${s.host}/${s.site}${j.externalPath}`,
                locations: [workdayLocation(j.locationsText, j.externalPath)], postedAt: workdayPosted(j.postedOn), active: true, category: categoryOf(j.title),
            });
        }
        if (!data.total) break; // nothing open there at all
    }
    return [...out.values()];
}

/** Every Workday employer a listing has ever linked to, plus the built-in California list. */
async function workdaySites(db: typeof defaultDb): Promise<WorkdaySite[]> {
    const sites = new Map<string, WorkdaySite>();
    const key = (s: { host: string; site: string }) => `${s.host}/${s.site}`.toLowerCase();
    for (const [host, site, company] of WORKDAY_SITES) sites.set(key({ host, site }), { host, site, company });
    const jobs = await db.job.findMany({ where: { applyUrl: { contains: 'myworkdayjobs.com' } }, select: { applyUrl: true, company: { select: { name: true } } } });
    for (const j of jobs) { const s = workdaySite(j.applyUrl); if (s && !sites.has(key(s))) sites.set(key(s), { ...s, company: j.company.name }); }
    return [...sites.values()];
}

// ---------------------------------------------------------------------------- others

async function searchAmazon(): Promise<FeedListing[]> {
    const out = new Map<string, FeedListing>();
    await Promise.all(['software development engineer intern', 'software development engineer new grad', 'software engineer university', 'data engineer entry level'].map(async q => {
        const params = new URLSearchParams({ base_query: q, loc_query: 'California, United States', country: 'USA', result_limit: '100', offset: '0', sort: 'recent' });
        const data = await (await request(`https://www.amazon.jobs/en/search.json?${params}`)).json() as { jobs?: Array<Record<string, any>> };
        for (const j of data.jobs ?? []) {
            out.set(j.id_icims, {
                id: String(j.id_icims), company: 'Amazon', title: j.title, url: `https://www.amazon.jobs${j.job_path}`, locations: [String(j.normalized_location ?? j.location).replace(/, USA$/, '')],
                postedAt: j.posted_date ? new Date(j.posted_date) : null, active: true, category: j.is_intern ? 'internship' : j.university_job ? 'newgrad' : categoryOf(j.title),
                descriptionHtml: [j.description, '<h3>Basic qualifications</h3>', j.basic_qualifications, '<h3>Preferred qualifications</h3>', j.preferred_qualifications].filter(Boolean).join('<br>'),
            });
        }
    }));
    return [...out.values()];
}

async function searchWorkable(): Promise<FeedListing[]> {
    const out = new Map<string, FeedListing>();
    // One search after another: they turn away a burst of requests. What was found before that still counts.
    for (const [query, location] of [['software engineer', 'California'], ['software engineer intern', 'United States'], ['junior software developer', 'United States'], ['data analyst', 'California'], ['software intern', 'California']]) {
        let token = '';
        for (let page = 0; page < 4; page++) {
            let data: { jobs?: Array<Record<string, any>>; nextPageToken?: string };
            try { data = await (await request(`https://jobs.workable.com/api/v1/jobs?${new URLSearchParams({ query, location, ...(token ? { pageToken: token } : {}) })}`)).json(); } catch (e) { if (out.size) return [...out.values()]; throw e; }
            for (const j of data.jobs ?? []) {
                const place = [j.location?.city, j.location?.subregion].filter(Boolean).join(', ');
                out.set(j.id, {
                    id: j.id, company: j.company?.title ?? 'Unknown', title: j.title, url: j.url, locations: [place || j.location?.countryName || '', ...(j.workplace === 'remote' ? [`Remote, ${j.location?.countryName ?? ''}`] : [])],
                    postedAt: j.created ? new Date(j.created) : null, active: j.state !== 'closed', category: categoryOf(j.title), descriptionHtml: [j.description, j.requirementsSection].filter(Boolean).join(''),
                });
            }
            token = data.nextPageToken ?? '';
            if (!token || !data.jobs?.length) break;
        }
    }
    return [...out.values()];
}

async function searchHimalayas(): Promise<FeedListing[]> {
    const out = new Map<string, FeedListing>();
    const searches: Array<Record<string, string>> = [{ q: 'software engineer', seniority: 'Entry-level' }, { q: 'developer', seniority: 'Entry-level' }, { q: 'software', employment_type: 'Intern' }, { q: 'data', employment_type: 'Intern' }];
    await Promise.all(searches.map(async (q: Record<string, string>) => {
        const data = await (await request(`https://himalayas.app/jobs/api/search?${new URLSearchParams({ country: 'US', ...q })}`)).json() as { jobs?: Array<Record<string, any>> };
        for (const j of data.jobs ?? []) {
            out.set(j.guid, {
                id: String(j.guid).split('/companies/').pop()!, company: j.companyName, title: j.title, url: String(j.applicationLink).split('?')[0], locations: ['Remote, United States'],
                postedAt: j.pubDate ? new Date(j.pubDate * 1000) : null, active: true, category: j.employmentType === 'Intern' ? 'internship' : categoryOf(j.title), descriptionHtml: j.description,
            });
        }
    }));
    return [...out.values()];
}

/** Y Combinator's public job pages carry their listings as JSON. No dates, so they count as found today. */
async function searchYc(): Promise<FeedListing[]> {
    const out = new Map<string, FeedListing>();
    await Promise.all(['software-engineer/san-francisco', 'software-engineer/los-angeles', 'software-engineer/remote', 'software-engineer'].map(async path => {
        const page = await (await request(`https://www.ycombinator.com/jobs/role/${path}`, { headers: { Accept: 'text/html' } })).text();
        const raw = page.match(/data-page="([^"]+)"/)?.[1];
        const jobs = raw ? (JSON.parse(decodeHtmlEntities(raw)).props?.jobPostings ?? []) as Array<Record<string, any>> : [];
        for (const j of jobs) {
            const years = Number(String(j.minExperience ?? '').match(/\d+/)?.[0]);
            if (years >= 3) continue;
            out.set(String(j.id), {
                id: String(j.id), company: j.companyName, title: j.title, url: `https://www.ycombinator.com${j.url}`, locations: String(j.location ?? '').split(' / ').map(l => l.replace(/, US$/, '')),
                postedAt: null, active: true, category: j.type === 'Internship' ? 'internship' : /new grad/i.test(j.minExperience ?? '') ? 'newgrad' : categoryOf(j.title), minYears: Number.isNaN(years) ? null : years,
            });
        }
    }));
    return [...out.values()];
}

/** Built In's card markup: title, company and place from each result. */
export function builtInCards(page: string, region: string): FeedListing[] {
    return page.split('data-id="job-card"').slice(1).flatMap(card => {
        const link = card.match(/href="(\/job\/[^"]+\/(\d+))"[^>]*data-id="job-card-title"[^>]*>([^<]+)/);
        const company = card.match(/data-id="company-title"[^>]*>\s*<span>([^<]+)/)?.[1];
        if (!link || !company) return [];
        const text = htmlToText(decodeHtmlEntities(card.slice(0, 9000)));
        const place = text.match(/([A-Z][A-Za-z .]+, (?:CA|California))\b/)?.[1]?.replace('California', 'CA') .replace(/^.*\bAgo\s+/i, '').replace(/^(?:(?:Remote or Hybrid|In-Office or Remote|In-Office|Office|Hybrid|Remote|In)\s+)+/, '') ?? region;
        const age = text.match(/(\d+|an?) (minute|hour|day)s? ago/i);
        const unit = { minute: 60_000, hour: 3_600_000, day: DAY }[age?.[2].toLowerCase() as 'day'] ?? 0;
        const title = decodeHtmlEntities(link[3]).trim();
        return [{
            id: link[2], company: decodeHtmlEntities(company).trim(), title, url: `https://builtin.com${link[1]}`, locations: [place],
            postedAt: age ? new Date(Date.now() - (Number(age[1]) || 1) * unit) : null, active: true, category: categoryOf(title),
        }];
    });
}

async function searchBuiltIn(): Promise<FeedListing[]> {
    const out = new Map<string, FeedListing>();
    const pages = ([['www.builtinsf.com', 'San Francisco, CA'], ['www.builtinla.com', 'Los Angeles, CA']] as const).flatMap(([host, region]) =>
        ['dev-engineering/internship', 'dev-engineering/entry-level', 'dev-engineering/entry-level?page=2', 'dev-engineering/entry-level?page=3', 'data-analytics/entry-level', 'data-analytics/internship'].map(p => ({ url: `https://${host}/jobs/${p}`, region })));
    await pLimit(3, pages.map(p => async () => {
        for (const l of builtInCards(await (await request(p.url, { headers: { Accept: 'text/html' } })).text(), p.region)) out.set(l.id, l);
    }));
    return [...out.values()];
}

// ---------------------------------------------------------------------------- all of them

export interface SearchResult { source: string; listings: FeedListing[]; /** False when part of it failed, so missing jobs may still be open. */ complete: boolean; note?: string }

export async function searchEverywhere(log: (m: string) => void, db = defaultDb): Promise<SearchResult[]> {
    const workday = async (): Promise<SearchResult> => {
        const sites = await workdaySites(db);
        const found: FeedListing[] = [];
        let failed = 0;
        // One request at a time per employer, and not too many employers at once: Workday shares a limit.
        await pLimit(8, sites.map(s => async () => { try { found.push(...await searchWorkday(s)); } catch { failed++; } }));
        return { source: 'workday', listings: found, complete: failed === 0, note: `${sites.length} employers, ${failed} didn't answer` };
    };
    const one = (source: string, fn: () => Promise<FeedListing[]>) => async (): Promise<SearchResult> => ({ source, listings: await fn(), complete: true });
    const jobs: Array<[string, () => Promise<SearchResult>]> = [
        ['workday', workday], ['amazon', one('amazon', searchAmazon)], ['workable', one('workable', searchWorkable)],
        ['himalayas', one('himalayas', searchHimalayas)], ['yc', one('yc', searchYc)], ['builtin', one('builtin', searchBuiltIn)],
    ];
    const done = await Promise.all(jobs.map(async ([name, run]) => {
        try { const r = await run(); log(`  ${name}: ${r.listings.length} found${r.note ? ` (${r.note})` : ''}`); return r; }
        catch (err) { log(`  ERROR ${name}: ${err instanceof Error ? err.message : err}`); return null; }
    }));
    return done.filter((r): r is SearchResult => !!r);
}
