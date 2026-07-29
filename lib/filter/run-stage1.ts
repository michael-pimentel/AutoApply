import { db } from '../db/db';
import { runStage1Filter } from './stage1';
import { DEFAULT_FILTER_PREFS } from './defaults';
import type { FilterableJob, FunnelCounts } from './types';

export interface ScorableSurvivor extends FilterableJob {
    descriptionText: string | null;
    descriptionHtml: string | null;
    reviewScore: number | null;
}

export interface RunStage1Output {
    userId: string;
    survivors: ScorableSurvivor[];
    funnel: FunnelCounts;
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
export async function runStage1(userId?: string): Promise<RunStage1Output> {
    const user = userId
        ? await db.user.findUniqueOrThrow({ where: { id: userId } })
        : await db.user.findFirstOrThrow();

    const { prefs, seeded } = await getOrSeedFilterPrefs(user.id);

    const blacklist = await db.companyBlacklist.findMany({
        where: { userId: user.id },
        select: { companyName: true },
    });
    const blacklistedNames = new Set(blacklist.map(b => b.companyName.toLowerCase()));

    const jobs = await db.job.findMany({
        where: { closedAt: null },
        select: {
            id: true,
            title: true,
            location: true,
            remote: true,
            firstSeenAt: true,
            salaryMin: true,
            salaryMax: true,
            descriptionText: true,
            descriptionHtml: true,
            company: { select: { name: true } },
            review: { select: { status: true, score: true } },
        },
    });

    const filterable: ScorableSurvivor[] = jobs.map(j => ({
        id: j.id,
        title: j.title,
        location: j.location,
        remote: j.remote,
        firstSeenAt: j.firstSeenAt,
        companyName: j.company.name,
        reviewStatus: j.review?.status ?? null,
        salaryMin: j.salaryMin,
        salaryMax: j.salaryMax,
        descriptionText: j.descriptionText,
        descriptionHtml: j.descriptionHtml,
        reviewScore: j.review?.score ?? null,
    }));

    const { survivors, funnel } = runStage1Filter(filterable, prefs, blacklistedNames);

    return { userId: user.id, survivors, funnel, seededDefaultPrefs: seeded };
}
