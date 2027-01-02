/**
 * Listing feeds: sources that hand us individual job postings (company, title, link)
 * rather than an ATS board to poll. SimplifyJobs' listings.json is the big one -- it
 * covers Workday, iCIMS and company career sites that the board pollers can't reach.
 *
 * Each listing is stored under a Company with ats = FEED (never polled), keyed by the
 * listing's own id. A listing that goes inactive or disappears gets closedAt.
 */
import { db as defaultDb } from '../db/db';
import { USER_AGENT, decodeHtmlEntities, htmlToText } from '../ats/http';
import { minYearsRequired } from '../filter/experience';
import { studentsOnly } from '../filter/eligibility';
import { detectApplyAts } from '../ats/apply-ats';
import { isUsLocation } from '../filter/location';
import { isLocalLocation } from '../filter/local';
import { computeHeuristicScore } from '../filter/heuristic';
import type { CompiledTitlePatterns } from '../filter/stage1';

export interface FeedListing {
    /** Stable id within the feed. */
    id: string;
    company: string;
    title: string;
    url: string;
    locations: string[];
    postedAt: Date | null;
    active: boolean;
    category: 'newgrad' | 'internship' | null;
    descriptionText?: string | null;
    descriptionHtml?: string | null;
    /** Years asked for, when the source says so outright. */
    minYears?: number | null;
    terms?: string[];
    degrees?: string[];
}

export interface FeedIngestSummary {
    feed: string;
    seen: number;
    kept: number;
    jobsNew: number;
    jobsUpdated: number;
    jobsClosed: number;
}

export interface FeedIngestOptions {
    /** Stored on Job.source, e.g. "simplify" or "local". */
    source: string;
    listings: FeedListing[];
    maxAgeDays: number;
    /** Exclude patterns (seniority etc.) are always applied. Include patterns only when requireTitleMatch. */
    titleFilter?: CompiledTitlePatterns;
    requireTitleMatch?: boolean;
    resumeKeywords: string[];
    /** Keep non-US listings out. Local feeds pass false (they're local by construction). */
    usOnly?: boolean;
    /** Set false for searches, which don't list everything: close a job only after days of not seeing it. */
    listsEverything?: boolean;
    /** Jobs you added yourself: never close one for not seeing it again. */
    keepOld?: boolean;
}

// Abbreviations the feed uses that the US-location classifier doesn't know.
const LOCATION_ALIASES: Record<string, string> = {
    SF: 'San Francisco, CA',
    NYC: 'New York, NY',
    LA: 'Los Angeles, CA',
    DC: 'Washington, DC',
};

export function normalizeLocations(locations: string[]): string[] {
    return locations.map(l => LOCATION_ALIASES[l.trim()] ?? l.trim()).filter(Boolean);
}

function slug(name: string): string {
    return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'unknown';
}

export async function ingestListings(opts: FeedIngestOptions, db = defaultDb): Promise<FeedIngestSummary> {
    const summary: FeedIngestSummary = { feed: opts.source, seen: opts.listings.length, kept: 0, jobsNew: 0, jobsUpdated: 0, jobsClosed: 0 };
    const cutoff = Date.now() - opts.maxAgeDays * 86_400_000;
    const companyIds = new Map<string, string>();
    const keptIds = new Set<string>();

    async function companyId(name: string): Promise<string> {
        const token = `${opts.source}:${slug(name)}`;
        const cached = companyIds.get(token);
        if (cached) return cached;
        const row = await db.company.upsert({
            where: { ats_token: { ats: 'FEED', token } },
            create: { name, ats: 'FEED', token, active: true },
            update: { lastPolledAt: new Date(), lastOkAt: new Date() },
            select: { id: true },
        });
        companyIds.set(token, row.id);
        return row.id;
    }

    for (const raw of opts.listings) {
        const listing = raw.descriptionHtml && !raw.descriptionText ? { ...raw, descriptionText: htmlToText(decodeHtmlEntities(raw.descriptionHtml)) } : raw;
        if (!listing.active) continue;
        if (listing.postedAt && listing.postedAt.getTime() < cutoff) continue;

        const locations = normalizeLocations(listing.locations);
        const remote = locations.some(l => /remote/i.test(l));
        if (opts.usOnly !== false && locations.length && !locations.some(l => isUsLocation(l, /remote/i.test(l)))) continue;

        if (opts.titleFilter) {
            const t = listing.title;
            if (opts.titleFilter.excludeRe.some(re => re.test(t))) continue;
            if (opts.requireTitleMatch && opts.titleFilter.includeRe.length && !opts.titleFilter.includeRe.some(re => re.test(t))) continue;
        }

        const location = locations.join('; ') || null;
        const fields = {
            title: listing.title,
            location,
            remote,
            postedAt: listing.postedAt,
            source: opts.source,
            category: listing.category,
            isLocal: locations.some(l => isLocalLocation(l)),
            terms: listing.terms ?? [],
            degrees: listing.degrees ?? [],
        };
        // From the posting itself once it's been read (lib/sources/details.ts): don't undo that.
        const fromPosting = { applyUrl: listing.url, applyAts: detectApplyAts(listing.url), descriptionText: listing.descriptionText ?? null,
            ...(listing.descriptionHtml ? { descriptionHtml: listing.descriptionHtml } : {}),
            ...(listing.descriptionHtml || listing.minYears != null ? { minYears: listing.minYears ?? minYearsRequired(listing.descriptionText), studentsOnly: studentsOnly(listing.descriptionText) } : {}) };
        const cid = await companyId(listing.company);
        const externalId = `${opts.source}:${listing.id}`;
        keptIds.add(externalId);
        summary.kept++;

        const existing = await db.job.findUnique({
            where: { companyId_externalId: { companyId: cid, externalId } },
            select: { id: true, detailsCheckedAt: true, goneAt: true },
        });
        const job = await db.job.upsert({
            where: { companyId_externalId: { companyId: cid, externalId } },
            create: { companyId: cid, externalId, ...fields, ...fromPosting },
            update: { ...fields, ...(existing?.detailsCheckedAt ? {} : fromPosting), ...(existing?.goneAt ? {} : { closedAt: null }), filteredOut: false },
            select: { id: true },
        });
        if (existing) summary.jobsUpdated++; else summary.jobsNew++;

        // Once the posting has been read, the score from its full text stands.
        if (existing?.detailsCheckedAt && !listing.descriptionText) continue;
        const heuristicScore = computeHeuristicScore(opts.resumeKeywords, { title: listing.title, descriptionText: listing.descriptionText ?? null });
        await db.jobReview.upsert({
            where: { jobId: job.id },
            create: { jobId: job.id, status: 'NEW', heuristicScore },
            update: { heuristicScore },
        });
    }

    if (opts.keepOld) return summary;
    // Anything from this feed that's no longer listed (or went inactive) is closed.
    const stale = await db.job.findMany({
        where: { source: opts.source, closedAt: null, company: { ats: 'FEED' }, ...(opts.listsEverything === false ? { lastSeenAt: { lt: new Date(Date.now() - 5 * 86_400_000) } } : {}) },
        select: { id: true, externalId: true },
    });
    const toClose = stale.filter(j => !keptIds.has(j.externalId)).map(j => j.id);
    if (toClose.length) {
        const res = await db.job.updateMany({ where: { id: { in: toClose } }, data: { closedAt: new Date() } });
        summary.jobsClosed = res.count;
    }
    return summary;
}

// ---------------------------------------------------------------------------
// SimplifyJobs listings.json

/** A second community-run list in the same format; overlaps are dropped by posting link. */
const EXTRA_FEEDS: typeof SIMPLIFY_FEEDS = [
    { url: 'https://raw.githubusercontent.com/vanshb03/New-Grad-2027/dev/.github/scripts/listings.json', category: 'newgrad' },
    { url: 'https://raw.githubusercontent.com/vanshb03/Summer2027-Internships/dev/.github/scripts/listings.json', category: 'internship' },
];

const SIMPLIFY_FEEDS: Array<{ url: string; category: 'newgrad' | 'internship' }> = [
    { url: 'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json', category: 'newgrad' },
    { url: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json', category: 'internship' },
];

// Simplify's own categories. Hardware and Product roles aren't a fit for this resume.
const SIMPLIFY_CATEGORIES = new Set(['Software', 'AI/ML/Data', 'Quant']);

interface SimplifyRaw {
    id: string;
    company_name: string;
    title: string;
    url: string;
    locations?: string[];
    date_posted?: number;
    active?: boolean;
    is_visible?: boolean;
    category?: string;
    terms?: string[];
    degrees?: string[];
    season?: string;
}

export const fetchSimplifyListings = (opts: { includeInternships: boolean }) => fetchFeeds(SIMPLIFY_FEEDS, opts);
export const fetchExtraListings = (opts: { includeInternships: boolean }) => fetchFeeds(EXTRA_FEEDS, opts);

async function fetchFeeds(feeds: typeof SIMPLIFY_FEEDS, opts: { includeInternships: boolean }): Promise<FeedListing[]> {
    const out: FeedListing[] = [];
    for (const feed of feeds) {
        if (feed.category === 'internship' && !opts.includeInternships) continue;
        const res = await fetch(feed.url, { headers: { 'User-Agent': USER_AGENT } });
        if (!res.ok) throw new Error(`Simplify feed ${feed.url}: HTTP ${res.status}`);
        const raw = (await res.json()) as SimplifyRaw[];
        for (const r of raw) {
            if (r.category && !SIMPLIFY_CATEGORIES.has(r.category)) continue;
            out.push({
                id: r.id,
                company: r.company_name,
                title: r.title,
                url: r.url,
                locations: r.locations ?? [],
                postedAt: r.date_posted ? new Date(r.date_posted * 1000) : null,
                active: r.active !== false && r.is_visible !== false,
                category: feed.category,
                terms: r.terms ?? [],
                degrees: r.degrees ?? [],
            });
        }
    }
    return out;
}
