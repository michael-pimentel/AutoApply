import { db } from '../db/db';
import { runStage1Filter } from './stage1';
import { DEFAULT_FILTER_PREFS } from './defaults';
import type { FilterableJob, FunnelCounts } from './types';

export interface ScorableSurvivor extends FilterableJob {
    companyId: string;
    applyUrl: string;
    descriptionText: string | null;
    descriptionHtml: string | null;
    reviewScore: number | null;
    reviewScoreReason: string | null;
    reviewHeuristicScore: number | null;
}

export interface RunStage1Output {
    userId: string;
    survivors: ScorableSurvivor[];
    funnel: FunnelCounts;
    /**
     * True count of every open job regardless of age, from a cheap COUNT query --
     * NOT the pool `funnel.total` is measured against. `funnel.total` (and everything
     * downstream of it) only sees jobs within the age window, since that window is
     * pushed into SQL for performance (see runStage1() below); this field exists so
     * callers can still show/log the full breadth of what's being tracked.
     */
    totalOpenJobsAllTime: number;
    seededDefaultPrefs: boolean;
}

/** Loads (or seeds, if missing) UserFilterPrefs for the given user -- or the first user if none given. */
async function getOrSeedFilterPrefs(userId: string): Promise<{ prefs: typeof DEFAULT_FILTER_PREFS; seeded: boolean }> {
    const existing = await db.userFilterPrefs.findUnique({ where: { userId } });
    if (existing) {
        return {
            prefs: {
                titleIncludePatterns: existing.titleIncludePatterns,
                titleExcludePatterns: existing.titleExcludePatterns,
                excludeSeniorityPatterns: existing.excludeSeniorityPatterns,
                locationAllow: existing.locationAllow,
                usOnly: existing.usOnly,
                remoteOnly: existing.remoteOnly,
                maxAgeDays: existing.maxAgeDays,
                minSalary: existing.minSalary,
            },
            seeded: false,
        };
    }

    await db.userFilterPrefs.create({ data: { userId, ...DEFAULT_FILTER_PREFS } });
    return { prefs: DEFAULT_FILTER_PREFS, seeded: true };
}

/** Runs Stage 1 against the live database for the given user (defaults to the only/first user). */
export async function runStage1(userId?: string, opts: { maxAgeDays?: number } = {}): Promise<RunStage1Output> {
    const user = userId
        ? await db.user.findUniqueOrThrow({ where: { id: userId } })
        : await db.user.findFirstOrThrow();

    const { prefs: storedPrefs, seeded } = await getOrSeedFilterPrefs(user.id);
    // The triage page loads a wider window and lets the user narrow it with "Posted within".
    const prefs = opts.maxAgeDays ? { ...storedPrefs, maxAgeDays: Math.max(storedPrefs.maxAgeDays, opts.maxAgeDays) } : storedPrefs;

    const blacklist = await db.companyBlacklist.findMany({
        where: { userId: user.id },
        select: { companyName: true },
    });
    const blacklistedNames = new Set(blacklist.map(b => b.companyName.toLowerCase()));

    // filteredOut jobs no longer match the ingest title filter -- kept in the table, never shown.
    const totalOpenJobsAllTime = await db.job.count({ where: { closedAt: null, filteredOut: false } });

    // Stage 1's decision (title/location/age/salary/blacklist) only needs the lightweight
    // FilterableJob slice -- NOT descriptionText/descriptionHtml, which are large @db.Text
    // columns. Fetching those for every open job just to discard all but a few hundred of
    // them was the biggest single cost behind the triage page's multi-second load (Bug 3);
    // full detail is fetched only for the jobs that actually survive, in a second query.
    //
    // The age cutoff is *also* pushed into this query (mirrors effectivePostedAt() in
    // stage1.ts: postedAt when present, else firstSeenAt) rather than left for
    // runStage1Filter's own age-filter step to apply in JS. Almost every open job is
    // older than the window (18,351 open vs. a few thousand within 14 days on this
    // dataset), so filtering in SQL -- where the index can do it -- instead of fetching
    // every row over the network was the other big cost. The consequence: `funnel.total`
    // and `funnel.afterAge` below now describe the age-restricted pool, not literally
    // every open job ever seen -- that true count is returned separately as
    // `totalOpenJobsAllTime` so nothing is lost, just no longer the funnel's baseline.
    const cutoff = new Date(Date.now() - prefs.maxAgeDays * 24 * 60 * 60 * 1000);

    const jobs = await db.job.findMany({
        where: {
            closedAt: null,
            filteredOut: false,
            OR: [{ postedAt: { gte: cutoff } }, { postedAt: null, firstSeenAt: { gte: cutoff } }],
        },
        select: {
            id: true,
            title: true,
            location: true,
            remote: true,
            firstSeenAt: true,
            postedAt: true,
            salaryMin: true,
            salaryMax: true,
            company: { select: { name: true } },
            review: { select: { status: true } },
        },
    });

    const filterable: FilterableJob[] = jobs.map(j => ({
        id: j.id,
        title: j.title,
        location: j.location,
        remote: j.remote,
        firstSeenAt: j.firstSeenAt,
        postedAt: j.postedAt,
        companyName: j.company.name,
        reviewStatus: j.review?.status ?? null,
        salaryMin: j.salaryMin,
        salaryMax: j.salaryMax,
    }));

    const { survivors: filtered, funnel } = runStage1Filter(filterable, prefs, blacklistedNames);

    const details = await db.job.findMany({
        where: { id: { in: filtered.map(j => j.id) } },
        select: {
            id: true,
            applyUrl: true,
            companyId: true,
            descriptionText: true,
            descriptionHtml: true,
            review: { select: { score: true, scoreReason: true, heuristicScore: true } },
        },
    });
    const detailById = new Map(details.map(d => [d.id, d]));

    // Survivor count is small (usually a few hundred), so a possibly-missing detail row
    // (e.g. a job closed in the gap between the two queries) is dropped rather than
    // papered over with placeholder values.
    const survivors: ScorableSurvivor[] = filtered.flatMap(j => {
        const detail = detailById.get(j.id);
        if (!detail) return [];
        return [{
            ...j,
            companyId: detail.companyId,
            applyUrl: detail.applyUrl,
            descriptionText: detail.descriptionText,
            descriptionHtml: detail.descriptionHtml,
            reviewScore: detail.review?.score ?? null,
            reviewScoreReason: detail.review?.scoreReason ?? null,
            reviewHeuristicScore: detail.review?.heuristicScore ?? null,
        }];
    });

    return { userId: user.id, survivors, funnel, totalOpenJobsAllTime, seededDefaultPrefs: seeded };
}
