import type { FilterableJob, FilterPrefsInput, Stage1Result } from './types';

const SKIPPED_STATUSES = new Set(['SKIP', 'APPLIED']);

function salaryPasses(job: FilterableJob, minSalary: number | null): boolean {
    if (minSalary == null) return true;
    // CRITICAL: unknown salary must pass every salary check. Four of five ATS
    // providers never report salary -- treating "unknown" as "fails" would
    // silently drop the large majority of an otherwise-matching feed.
    if (job.salaryMin == null && job.salaryMax == null) return true;
    const best = job.salaryMax ?? job.salaryMin!;
    return best >= minSalary;
}

function locationPasses(job: FilterableJob, prefs: FilterPrefsInput, locationRe: RegExp[]): boolean {
    if (prefs.remoteOnly) return job.remote === true;
    if (job.remote === true) return true;
    if (!job.location) return false;
    return locationRe.some(r => r.test(job.location!));
}

/**
 * The date the age filter actually judges a job by. postedAt (when the ATS reports
 * it) reflects when the job was really listed; firstSeenAt only reflects when OUR
 * ingest first noticed it, which is "today" for every job on a first-ever ingest run
 * regardless of how old the underlying posting actually is. Not every provider
 * reports postedAt, so this falls back rather than dropping those jobs outright.
 */
export function effectivePostedAt(job: Pick<FilterableJob, 'postedAt' | 'firstSeenAt'>): Date {
    return job.postedAt ?? job.firstSeenAt;
}

/**
 * Pure, DB-free deterministic filter. Named funnel steps match what the caller is
 * expected to log: total -> afterTitleInclude -> afterTitleExclude -> afterLocation
 * -> afterAge -> final. Company-blacklist, already-reviewed (SKIP/APPLIED), and the
 * salary check aren't named steps individually -- they're folded into `final`.
 */
export function runStage1Filter<T extends FilterableJob>(
    jobs: T[],
    prefs: FilterPrefsInput,
    blacklistedCompanyNames: ReadonlySet<string>,
    now: Date = new Date()
): Stage1Result<T> {
    const includeRe = prefs.titleIncludePatterns.map(p => new RegExp(p, 'i'));
    const excludeRe = [...prefs.titleExcludePatterns, ...prefs.excludeSeniorityPatterns].map(p => new RegExp(p, 'i'));
    const locationRe = prefs.locationAllow.map(p => new RegExp(p, 'i'));
    const maxAgeMs = prefs.maxAgeDays * 24 * 60 * 60 * 1000;

    const total = jobs.length;

    let pool = jobs.filter(j => includeRe.some(r => r.test(j.title)));
    const afterTitleInclude = pool.length;

    pool = pool.filter(j => !excludeRe.some(r => r.test(j.title)));
    const afterTitleExclude = pool.length;

    pool = pool.filter(j => locationPasses(j, prefs, locationRe));
    const afterLocation = pool.length;

    pool = pool.filter(j => now.getTime() - effectivePostedAt(j).getTime() <= maxAgeMs);
    const afterAge = pool.length;

    pool = pool
        .filter(j => !blacklistedCompanyNames.has(j.companyName.toLowerCase()))
        .filter(j => !j.reviewStatus || !SKIPPED_STATUSES.has(j.reviewStatus))
        .filter(j => salaryPasses(j, prefs.minSalary));
    const final = pool.length;

    return {
        survivors: pool,
        funnel: { total, afterTitleInclude, afterTitleExclude, afterLocation, afterAge, final },
    };
}
