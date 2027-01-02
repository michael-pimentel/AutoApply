/**
 * The daily "Today" queue: every open job you haven't applied to, skipped, or queued,
 * ranked so the best fits and quick wins come first.
 */
import { db } from '../db/db';
import { canAutoApply } from '../ats/apply-ats';
import { fieldOf, levelOf, ruledOutBy, termIsOver, termsOf, type Field, type Level } from '../filter/eligibility';
import { isUsLocation, statesIn } from '../filter/location';
import { isTechTitle, needsActiveClearance } from '../filter/relevance';
import { postingKey } from './posting-key';

export interface QueueJob {
    id: string;
    title: string;
    company: string;
    location: string | null;
    remote: boolean;
    applyUrl: string;
    applyAts: string | null;
    autoApply: boolean;
    isLocal: boolean;
    states: string[];
    level: Level;
    field: Field;
    /** Years of experience asked for; null = the posting doesn't say. */
    years: number | null;
    /** We've read the posting itself, so `years` null really means "not stated". */
    read: boolean;
    terms: string[];
    /** Why you can't apply ("Current students only"), or null. */
    ruledOut: string | null;
    postedAt: string;
    rank: number;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function hasGraduated(p: { graduationMonth: string | null; graduationYear: string | null } | null, now = new Date()): boolean {
    const year = Number(p?.graduationYear);
    if (!year) return false;
    const month = MONTHS.indexOf((p?.graduationMonth ?? '').toLowerCase());
    return new Date(year, month < 0 ? 12 : month + 1, 1) <= now;
}

const DAY = 86_400_000;
/** Postings asking for at least this many years are hidden: a new grad won't get past the screen. */
const TOO_MANY_YEARS = 4;
/** Company boards are re-read on every pull and closed jobs dropped, so an older posting there is still open. */
const BOARD_MAX_AGE_DAYS = 90;

/** Same company + same role, ignoring start terms and campuses ("(UIUC Spring 2027)") but not teams ("(Backend)"). */
export function dedupeKey(company: string, title: string): string {
    const norm = (s: string) => s.toLowerCase()
        .replace(/\([^)]*\b(spring|summer|fall|winter|20\d\d|remote|hybrid|onsite)\b[^)]*\)/g, ' ')
        .replace(/[^a-z0-9+#]+/g, ' ').trim();
    return `${norm(company)}|${norm(title)}`;
}

export function rankJob(j: {
    heuristicScore: number | null; source: string; isLocal: boolean; category: string | null;
    applyAts: string | null; postedAt: Date | null; firstSeenAt: Date; title: string; minYears?: number | null;
}, now = Date.now()): number {
    let rank = j.heuristicScore ?? 0;
    // Feed listings carry no description, so their skill-overlap score is near zero even
    // though the feed is hand-curated early-career roles. Give them a fair baseline.
    if (j.source === 'simplify') rank = Math.max(rank, 35) + 10;
    // Same for company-board jobs that say they're entry-level: their score comes from keyword
    // overlap with a long description and lands well below a feed listing for the same role.
    else if (j.category === 'newgrad' || (j.minYears != null && j.minYears <= 1)) rank = Math.max(rank, 35) + 8;
    else if (j.category === 'internship') rank = Math.max(rank, 35) + 5;
    if (j.isLocal) rank += 30;
    if (j.category === 'newgrad') rank += 12;
    if (j.category === 'internship') rank -= 4;
    if (canAutoApply(j.applyAts)) rank += 8;
    if (/\b(software|backend|full[\s-]?stack|machine learning|ml|ai)\b/i.test(j.title)) rank += 5;
    if (j.minYears != null) rank += j.minYears >= 3 ? -15 : j.minYears === 2 ? -4 : 6;
    const age = (now - (j.postedAt ?? j.firstSeenAt).getTime()) / DAY;
    if (age <= 2) rank += 12; else if (age <= 7) rank += 6; else if (age > 45) rank -= 18; else if (age > 21) rank -= 10;
    if (needsActiveClearance(j.title)) rank -= 25;
    return Math.round(rank);
}

export async function buildTodayQueue(userId: string): Promise<{ jobs: QueueJob[] }> {
    const prefs = await db.userFilterPrefs.findUnique({ where: { userId } });
    const graduated = hasGraduated(await db.userProfile.findUnique({ where: { userId }, select: { graduationMonth: true, graduationYear: true } }));
    const includeInternships = prefs?.includeInternships ?? true;
    const maxAgeDays = Math.max(prefs?.maxAgeDays ?? 14, 21);
    const cutoff = new Date(Date.now() - maxAgeDays * DAY);
    const boardCutoff = new Date(Date.now() - Math.max(maxAgeDays, BOARD_MAX_AGE_DAYS) * DAY);
    const localCutoff = new Date(Date.now() - 90 * DAY);

    const blacklist = new Set(
        (await db.companyBlacklist.findMany({ where: { userId }, select: { companyName: true } }))
            .map(b => b.companyName.toLowerCase())
    );

    const rows = await db.job.findMany({
        where: {
            closedAt: null,
            filteredOut: false,
            applications: { none: { userId } },
            OR: [{ review: null }, { review: { status: { in: ['NEW', 'SHORTLIST'] } } }],
            AND: [
                { OR: [
                    { postedAt: { gte: cutoff } },
                    { postedAt: null, firstSeenAt: { gte: cutoff } },
                    { source: 'ats', postedAt: { gte: boardCutoff } },
                    { isLocal: true, OR: [{ postedAt: { gte: localCutoff } }, { postedAt: null }] },
                ] },
                { OR: [{ minYears: null }, { minYears: { lt: TOO_MANY_YEARS } }] },
                ...(includeInternships ? [] : [{ OR: [{ category: null }, { category: { not: 'internship' } }] }]),
            ],
        },
        select: {
            id: true, title: true, location: true, remote: true, applyUrl: true, applyAts: true,
            isLocal: true, category: true, source: true, postedAt: true, firstSeenAt: true, minYears: true,
            studentsOnly: true, terms: true, degrees: true, detailsCheckedAt: true,
            company: { select: { name: true } },
            review: { select: { heuristicScore: true } },
        },
        orderBy: { firstSeenAt: 'desc' },
        take: 20000,
    });
    // Whether we have the description, without loading megabytes of them.
    const unread = new Set((await db.job.findMany({ where: { closedAt: null, filteredOut: false, descriptionText: null }, select: { id: true } })).map(j => j.id));

    // Postings you've already applied to or approved, even if another source lists them too.
    const handled = await db.application.findMany({ where: { userId }, select: { job: { select: { applyUrl: true } } } });
    const seenPostings = new Set(handled.flatMap(a => (a.job ? [postingKey(a.job.applyUrl)] : [])));
    const usOnly = prefs?.usOnly ?? true;
    const seen = new Set<string>();
    const jobs: QueueJob[] = [];
    const now = Date.now();
    for (const r of rows) {
        if (blacklist.has(r.company.name.toLowerCase())) continue;
        if (usOnly && !r.isLocal && r.location && !isUsLocation(r.location, r.remote)) continue;
        if (!r.isLocal && !isTechTitle(r.title)) continue;
        const terms = r.category === 'internship' ? termsOf(r.title, r.terms) : [];
        if (termIsOver(terms)) continue;
        const posting = postingKey(r.applyUrl);
        if (seenPostings.has(posting)) continue;
        seenPostings.add(posting);
        const key = dedupeKey(r.company.name, r.title);
        if (seen.has(key)) continue;
        seen.add(key);
        const heuristicScore = r.review?.heuristicScore ?? null;
        jobs.push({
            id: r.id,
            title: r.title,
            company: r.company.name,
            location: r.location,
            remote: r.remote,
            applyUrl: r.applyUrl,
            applyAts: r.applyAts,
            autoApply: canAutoApply(r.applyAts),
            isLocal: r.isLocal,
            states: statesIn(r.location),
            level: levelOf(r),
            field: fieldOf(r.title),
            years: r.minYears,
            read: !unread.has(r.id),
            terms,
            ruledOut: ruledOutBy(r, graduated),
            postedAt: (r.postedAt ?? r.firstSeenAt).toISOString(),
            rank: rankJob({ ...r, heuristicScore }, now),
        });
    }
    return { jobs: spreadCompanies(jobs) };
}

/** Best first, but each company's 3rd, 4th... role sinks, so one day's batch isn't ten jobs at one place. */
export function spreadCompanies<T extends { company: string; rank: number }>(jobs: T[]): T[] {
    const count = new Map<string, number>();
    return [...jobs]
        .sort((a, b) => b.rank - a.rank)
        .map(j => {
            const n = (count.get(j.company.toLowerCase()) ?? 0) + 1;
            count.set(j.company.toLowerCase(), n);
            return n > 2 ? { ...j, rank: j.rank - 8 * (n - 2) } : j;
        })
        .sort((a, b) => b.rank - a.rank);
}

/** Save jobs for later. Saving never opens or sends anything. */
export async function saveJobs(userId: string, jobIds: string[]): Promise<{ saved: number }> {
    const jobs = await db.job.findMany({
        where: { id: { in: jobIds }, applications: { none: { userId } } },
        select: { id: true, applyAts: true },
    });
    const approvedAt = new Date();
    const { count } = await db.application.createMany({
        data: jobs.map(j => ({ userId, jobId: j.id, status: canAutoApply(j.applyAts) ? 'QUEUED' : 'MANUAL', method: 'manual', approvedAt })),
        skipDuplicates: true,
    });
    return { saved: count };
}

/** Each open form is a Chrome tab, so only a few at a time. */
export const MAX_OPEN = 10;

/** Ask the helper to open these jobs with the form filled in. You review and submit them. */
export async function openJobs(userId: string, jobIds: string[]): Promise<{ opening: number }> {
    const jobs = await db.job.findMany({ where: { id: { in: jobIds.slice(0, MAX_OPEN) } }, select: { id: true, applyAts: true } });
    let opening = 0;
    for (const job of jobs.filter(j => canAutoApply(j.applyAts))) {
        const now = new Date();
        const open = { status: 'OPENING', lastAttemptAt: now, errorMessage: null };
        const app = await db.application.upsert({
            where: { userId_jobId: { userId, jobId: job.id } },
            create: { userId, jobId: job.id, method: 'manual', approvedAt: now, ...open },
            update: {},
        });
        if (app.status === 'SUBMITTED' || app.status === 'FILLING') continue;
        await db.application.update({ where: { id: app.id }, data: open });
        opening++;
    }
    return { opening };
}

/** You say you applied (on any site). */
export async function markApplied(userId: string, jobIds: string[]): Promise<void> {
    const done = { status: 'SUBMITTED', submittedAt: new Date(), errorMessage: null };
    for (const jobId of jobIds) {
        await db.application.upsert({
            where: { userId_jobId: { userId, jobId } },
            create: { userId, jobId, method: 'manual', approvedAt: new Date(), ...done },
            update: done,
        });
    }
}

export async function unskipJobs(jobIds: string[]): Promise<void> {
    await db.jobReview.updateMany({ where: { jobId: { in: jobIds }, status: 'SKIP' }, data: { status: 'NEW', reviewedAt: null } });
}

export async function skipJobs(jobIds: string[]): Promise<void> {
    for (const jobId of jobIds) {
        await db.jobReview.upsert({
            where: { jobId },
            create: { jobId, status: 'SKIP', reviewedAt: new Date() },
            update: { status: 'SKIP', reviewedAt: new Date() },
        });
    }
}
