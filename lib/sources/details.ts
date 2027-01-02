/**
 * Reads the actual posting behind each listing-feed job. The feeds only give a title and a
 * link, so without this nothing can tell that a "new grad" role really asks for 3 years.
 * Uses each job system's public JSON where there is one, otherwise the JobPosting data
 * sites embed for search engines.
 */
import { db } from '../db/db';
import { USER_AGENT, decodeHtmlEntities, htmlToText } from '../ats/http';
import { detectApplyAts } from '../ats/apply-ats';
import { minYearsRequired } from '../filter/experience';
import { levelOf, studentsOnly } from '../filter/eligibility';
import { regionOf } from '../filter/region';
import { computeHeuristicScore } from '../filter/heuristic';

const TIMEOUT_MS = 12_000;
const AT_ONCE = 24;
const PER_HOST = 4;
const RETRY_AFTER_DAYS = 5;
/** Sources that give a title and a link but not the posting itself. */
const UNREAD_SOURCES = ['simplify', 'community', 'workday', 'yc', 'builtin'];
/** When a job system says "too many requests", leave all of it alone this long, a few times at most. */
const BACK_OFF_MS = 15_000;
const MAX_WAITS = 6;

class TooMany extends Error {}

export type Details = { html: string } | 'gone' | null;

async function get(url: string, accept: string, redirect: RequestRedirect = 'follow'): Promise<Response> {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept }, redirect, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 429) throw new TooMany();
    return res;
}

/** JSON API address for a posting, and where its description lives. Null: read the page instead. */
export function apiFor(url: string): { url: string; pick: (j: any) => string | undefined } | null {
    let u: URL;
    try { u = new URL(url); } catch { return null; }
    const parts = u.pathname.split('/').filter(Boolean);

    const gh = u.hostname.match(/^(?:job-boards|boards)(\.eu)?\.greenhouse\.io$/);
    if (gh && parts[1] === 'jobs' && parts[2]) {
        return { url: `https://boards-api${gh[1] ?? ''}.greenhouse.io/v1/boards/${parts[0]}/jobs/${parts[2]}`, pick: j => decodeHtmlEntities(j.content ?? '') };
    }
    if (u.hostname === 'jobs.lever.co' && parts[1]) {
        return {
            url: `https://api.lever.co/v0/postings/${parts[0]}/${parts[1]}`,
            pick: j => [j.description, ...(j.lists ?? []).map((l: any) => `<h3>${l.text}</h3><ul>${l.content}</ul>`), j.additional].filter(Boolean).join(''),
        };
    }
    if (/\.myworkdayjobs\.com$/.test(u.hostname)) {
        const rest = /^[a-z]{2}-[A-Z]{2}$/.test(parts[0]) ? parts.slice(1) : parts;
        const job = rest.indexOf('job');
        if (job < 1) return null;
        const path = rest.slice(job).filter(p => p !== 'apply' && p !== 'applyManually').join('/');
        return { url: `https://${u.hostname}/wday/cxs/${u.hostname.split('.')[0]}/${rest[0]}/${path}`, pick: j => j.jobPostingInfo?.jobDescription };
    }
    const oracle = /oraclecloud\.com$/.test(u.hostname) && u.pathname.match(/\/sites\/([^/]+)\/(?:.*\/)?job\/(\d+)/);
    if (oracle) {
        return {
            url: `https://${u.hostname}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${oracle[2]}%22,siteNumber=${oracle[1]}`,
            pick: j => { const i = j.items?.[0]; return i && [i.ExternalDescriptionStr, i.ExternalResponsibilitiesStr, i.ExternalQualificationsStr].filter(Boolean).join(''); },
        };
    }
    const sr = u.hostname === 'jobs.smartrecruiters.com' && parts[1]?.match(/^\d+/);
    if (sr) {
        return {
            url: `https://api.smartrecruiters.com/v1/companies/${parts[0]}/postings/${sr[0]}`,
            pick: j => Object.values(j.jobAd?.sections ?? {}).map((s: any) => `<h3>${s.title ?? ''}</h3>${s.text ?? ''}`).join(''),
        };
    }
    return null;
}

/** The description from a page's embedded schema.org JobPosting. */
export function jobPostingHtml(page: string): string | null {
    for (const m of page.matchAll(/<script[^>]*application\/ld(?:\+|&#x2B;|&#43;)json[^>]*>([\s\S]*?)<\/script>/gi)) {
        try {
            const data = JSON.parse(m[1].trim());
            const all = [data, ...(Array.isArray(data) ? data : []), ...(data?.['@graph'] ?? [])];
            const job = all.find(d => d && [d['@type']].flat().includes('JobPosting'));
            if (typeof job?.description !== 'string') continue;
            const parts = [job.description, job.qualifications, job.experienceRequirements].filter((p): p is string => typeof p === 'string');
            return parts.map(p => (/&lt;[a-z]/i.test(p) ? decodeHtmlEntities(p) : p)).join('<br>');
        } catch { /* not valid JSON: try the next block */ }
    }
    // Same data as attributes in the page (SuccessFactors and others).
    const start = page.search(/<[a-z]+[^>]*itemprop=["']description["'][^>]*>/i);
    if (start >= 0) {
        const body = page.slice(start, start + 40_000).split(/<footer|<\/main|class="[^"]*(?:similar|related)-?jobs/i)[0].replace(/<[^>]*$/, '');
        if (htmlToText(body).length > 200) return body;
    }
    return null;
}

export async function fetchDetails(url: string): Promise<Details> {
    const api = apiFor(url);
    if (api) {
        const res = await get(api.url, 'application/json');
        if (res.status === 404 || res.status === 410) return 'gone';
        if (!res.ok) return null;
        const body = await res.json();
        if (/oraclecloud/.test(api.url) && Array.isArray(body.items) && !body.items.length) return 'gone';
        const html = api.pick(body);
        return html ? { html } : null;
    }
    const page = new URL(url);
    if (/icims\.com$/.test(page.hostname)) page.searchParams.set('in_iframe', '1');
    const res = await get(page.toString(), 'text/html');
    // A company's own site may answer 404 to a script but not to you, so only 410 is trusted.
    if (res.status === 410) return 'gone';
    if (!res.ok || !/html/.test(res.headers.get('content-type') ?? '')) return null;
    const html = jobPostingHtml((await res.text()).slice(0, 3_000_000));
    return html ? { html } : null;
}

/** The second feed links through its own short links; follow one hop to the employer's page. */
async function resolveLink(url: string): Promise<string> {
    if (!/^https:\/\/go\.vansh\.nyc\//.test(url)) return url;
    const next = (await get(url, 'text/html', 'manual')).headers.get('location');
    if (!next || !/^https?:/.test(next)) return url;
    const u = new URL(next);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|src$|source$)/i.test(k)) u.searchParams.delete(k);
    return u.toString();
}

export interface DetailsSummary { checked: number; read: number; gone: number }

/** Re-check postings we've already read, in case the rules changed since. */
async function recheck(): Promise<void> {
    const jobs = await db.job.findMany({ where: { closedAt: null, descriptionText: { not: null }, source: { in: UNREAD_SOURCES } }, select: { id: true, descriptionText: true, minYears: true, studentsOnly: true } });
    for (const j of jobs) {
        const now = { minYears: minYearsRequired(j.descriptionText), studentsOnly: studentsOnly(j.descriptionText) };
        if (now.minYears !== j.minYears || now.studentsOnly !== j.studentsOnly) await db.job.update({ where: { id: j.id }, data: now, select: { id: true } });
    }
}

export async function readPostings(opts: { limit?: number; resumeKeywords?: string[]; log?: (m: string) => void } = {}): Promise<DetailsSummary> {
    await recheck();
    const all = await db.job.findMany({
        where: {
            closedAt: null, filteredOut: false, descriptionText: null, source: { in: UNREAD_SOURCES },
            OR: [{ detailsCheckedAt: null }, { detailsCheckedAt: { lt: new Date(Date.now() - RETRY_AFTER_DAYS * 86_400_000) } }],
        },
        select: { id: true, applyUrl: true, location: true, remote: true, title: true, category: true, minYears: true },
        orderBy: { postedAt: 'desc' },
    });
    // California first, then early-career: if a site stops answering, those are already read.
    const near = { bay: 0, ca: 1, remote: 2, other: 3 };
    const first = (j: (typeof all)[number]) => near[regionOf(j.location, j.remote)] * 2 + (['internship', 'newgrad', 'entry'].includes(levelOf(j)) ? 0 : 1);
    const jobs = all.map(j => ({ j, n: first(j) })).sort((a, b) => a.n - b.n).slice(0, opts.limit ?? 3000).map(x => x.j);
    const summary: DetailsSummary = { checked: 0, read: 0, gone: 0 };
    const busy = new Map<string, number>();
    const waiting = jobs.map(j => ({ id: j.id, url: j.applyUrl }));
    const titles = new Map(jobs.map(j => [j.id, j.title]));
    const resting = new Map<string, number>();
    const waits = new Map<string, number>();
    // By system, not by employer: every Workday site shares one limit.
    const hostOf = (url: string) => { try { return new URL(url).hostname.split('.').slice(-2).join('.'); } catch { return ''; } };
    const ready = (host: string) => (busy.get(host) ?? 0) < PER_HOST && (resting.get(host) ?? 0) < Date.now();

    async function one(job: { id: string; url: string }) {
        let details: Details = null;
        let url = job.url;
        try {
            url = await resolveLink(job.url);
            details = await fetchDetails(url);
        } catch (err) {
            if (err instanceof TooMany) {
                const host = hostOf(url);
                if ((resting.get(host) ?? 0) < Date.now()) {
                    resting.set(host, Date.now() + BACK_OFF_MS);
                    waits.set(host, (waits.get(host) ?? 0) + 1);
                }
                if (waits.get(host)! <= MAX_WAITS) waiting.push({ id: job.id, url });
                // Still refusing after a few waits: leave the rest of that system for the next pull.
                else for (let i = waiting.length - 1; i >= 0; i--) if (hostOf(waiting[i].url) === host) waiting.splice(i, 1);
                return;
            }
            /* unreachable or blocked: leave it marked as not read */
        }
        const now = new Date();
        const text = details && details !== 'gone' ? htmlToText(decodeHtmlEntities(details.html)) : null;
        await db.job.update({
            where: { id: job.id },
            data: {
                detailsCheckedAt: now,
                ...(url !== job.url ? { applyUrl: url, applyAts: detectApplyAts(url) } : {}),
                ...(details === 'gone' ? { goneAt: now, closedAt: now } : {}),
                ...(text && details !== 'gone' ? { descriptionHtml: details!.html, descriptionText: text, minYears: minYearsRequired(text), studentsOnly: studentsOnly(text) } : {}),
            },
            select: { id: true },
        });
        if (text && opts.resumeKeywords?.length) await db.jobReview.updateMany({ where: { jobId: job.id }, data: { heuristicScore: computeHeuristicScore(opts.resumeKeywords, { title: titles.get(job.id) ?? '', descriptionText: text }) } });
        summary.checked++;
        if (details === 'gone') summary.gone++; else if (text) summary.read++;
        if (summary.checked % 200 === 0) opts.log?.(`  read ${summary.checked} of ${jobs.length} postings`);
    }

    async function worker() {
        while (waiting.length) {
            const i = waiting.findIndex(j => ready(hostOf(j.url)));
            if (i < 0) { await new Promise(r => setTimeout(r, 50)); continue; }
            const [job] = waiting.splice(i, 1);
            const host = hostOf(job.url);
            busy.set(host, (busy.get(host) ?? 0) + 1);
            try { await one(job); } finally { busy.set(host, busy.get(host)! - 1); }
        }
    }
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, jobs.length) }, worker));
    return summary;
}
