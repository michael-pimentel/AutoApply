/**
 * The daily "Today" queue: every open job you haven't applied to, skipped, or queued,
 * ranked so the best fits and quick wins come first.
 */
import { db } from '../db/db';
import { canAutoApply } from '../ats/apply-ats';
import { fieldOf, levelOf, ruledOutBy, termIsOver, termsOf, type Field, type Level } from '../filter/eligibility';
import { isUsLocation, statesIn } from '../filter/location';
import { regionOf, type Region } from '../filter/region';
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
    /** A one-page form with no account (Greenhouse, Lever, Ashby). Other sites fill in step by step. */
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
    /** How well it fits, 0 to 100, and why. */
    fit: number;
    why: string[];
    region: Region;
    /** Where the listing came from ('ats' = the company's own board). */
    source: string;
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

const PLACE: Record<Region, [number, string | null]> = { bay: [30, 'Bay Area'], ca: [24, 'California'], remote: [14, 'Remote'], other: [0, null] };
const LEVEL: Record<Level, [number, string | null]> = {
    newgrad: [25, 'New-grad role'], entry: [22, 'Entry level'], internship: [17, 'Internship'], unstated: [8, null], experienced: [0, null],
};

/** How well a job fits, 0 to 100, and the main reasons: place, level, your skills, field, how fresh it is. */
export function fitOf(j: {
    heuristicScore: number | null; region: Region; isLocal: boolean; level: Level; field: Field; read: boolean;
    applyAts: string | null; postedAt: Date | null; firstSeenAt: Date; title: string; minYears?: number | null; ruledOut?: string | null;
}, now = Date.now()): { fit: number; why: string[] } {
    const why: string[] = [];
    let [fit, reason] = PLACE[j.region];
    if (j.isLocal) { fit = Math.max(fit, 27); reason = 'Near Modesto'; }
    if (reason) why.push(reason);
    const [levelPoints, levelName] = LEVEL[j.level];
    fit += levelPoints;
    if (levelName) why.push(levelName);
    // A posting we couldn't read says nothing about skills, so it gets a middling score.
    const skills = j.read ? Math.min(1, (j.heuristicScore ?? 0) / 55) : 0.45;
    fit += Math.round(skills * 22);
    if (j.read && skills >= 0.6) why.push('Matches your skills');
    fit += { software: 9, ai: 9, data: 7, infra: 5, embedded: 5, security: 4, it: 3, other: 0 }[j.field];
    if (j.minYears != null) {
        fit += j.minYears === 0 ? 4 : j.minYears === 1 ? 2 : j.minYears === 2 ? -6 : -16;
        if (j.minYears === 0) why.push('No experience asked');
    }
    const age = (now - (j.postedAt ?? j.firstSeenAt).getTime()) / DAY;
    fit += age <= 3 ? 8 : age <= 7 ? 6 : age <= 21 ? 3 : age <= 45 ? 0 : -6;
    if (age <= 3) why.push('New this week');
    if (canAutoApply(j.applyAts)) fit += 2;
    if (needsActiveClearance(j.title)) fit -= 20;
    if (j.ruledOut) fit -= 40;
    return { fit: Math.max(0, Math.min(100, Math.round(fit))), why };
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
                    { source: { notIn: ['simplify', 'community', 'local'] }, postedAt: { gte: boardCutoff } },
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
        const level = levelOf(r);
        const field = fieldOf(r.title);
        const region = regionOf(r.location, r.remote);
        const ruledOut = ruledOutBy(r, graduated);
        const read = !unread.has(r.id);
        const { fit, why } = fitOf({ ...r, heuristicScore, region, level, field, read, ruledOut }, now);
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
            level,
            field,
            years: r.minYears,
            read,
            terms,
            ruledOut,
            postedAt: (r.postedAt ?? r.firstSeenAt).toISOString(),
            fit,
            why,
            region,
            source: r.source,
            rank: fit,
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
            return n > 2 ? { ...j, rank: j.rank - 6 * (n - 2) } : j;
        })
        .sort((a, b) => b.rank - a.rank);
}

/** Save jobs for later. Saving never opens or sends anything. */
export async function saveJobs(userId: string, jobIds: string[]): Promise<{ saved: number }> {
    const jobs = await db.job.findMany({
        where: { id: { in: jobIds }, applications: { none: { userId } } },
        select: { id: true },
    });
    const approvedAt = new Date();
    const { count } = await db.application.createMany({
        data: jobs.map(j => ({ userId, jobId: j.id, status: 'QUEUED', method: 'manual', approvedAt })),
        skipDuplicates: true,
    });
    return { saved: count };
}

/** Each open form is a live page, so only a few at a time. */
export const MAX_OPEN = 10;

/** Ask the helper to open these jobs with the form filled in. You review and submit them. */
export async function openJobs(userId: string, jobIds: string[]): Promise<{ opening: number }> {
    const jobs = await db.job.findMany({ where: { id: { in: jobIds.slice(0, MAX_OPEN) } }, select: { id: true } });
    let opening = 0;
    for (const job of jobs) {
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
