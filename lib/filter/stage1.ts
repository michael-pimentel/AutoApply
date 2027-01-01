import type { FilterableJob, FilterPrefsInput, Stage1Result } from './types';
import { isUsLocation } from './location';
import { isCsJob } from './classify';

const SKIPPED_STATUSES = new Set(['SKIP', 'APPLIED']);

export interface CompiledTitlePatterns {
    includeRe: RegExp[];
    excludeRe: RegExp[];
}

/** Shared by stage1's title funnel steps and ingest's store-or-skip decision, so both
 *  always agree on what "matches" means. */
export function compileTitlePatterns(
    prefs: Pick<FilterPrefsInput, 'titleIncludePatterns' | 'titleExcludePatterns' | 'excludeSeniorityPatterns'>
): CompiledTitlePatterns {
    return {
        includeRe: prefs.titleIncludePatterns.map(p => new RegExp(p, 'i')),
        excludeRe: [...prefs.titleExcludePatterns, ...prefs.excludeSeniorityPatterns].map(p => new RegExp(p, 'i')),
    };
}

/** A title passes when it's an entry-level CS role (lib/filter/classify.ts) and matches none
 *  of the user's exclude patterns. The user's include keywords only add titles the
 *  classifier missed -- they can't let non-CS jobs through, which is how "intern"
 *  used to admit legal, sales and civil-engineering internships. */
export function titleMatchesFilter(title: string, compiled: CompiledTitlePatterns): boolean {
    if (compiled.excludeRe.some(r => r.test(title))) return false;
    return isCsJob(title) || compiled.includeRe.some(r => r.test(title) && !/intern|entry|junior|new grad/i.test(r.source));
}

/** Escapes regex metacharacters so a plain, user-typed keyword matches itself literally
 *  instead of being interpreted as a regex pattern. */
export function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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
    if (prefs.remoteOnly && job.remote !== true) return false;
    if (job.location && locationRe.some(r => r.test(job.location!))) return true;
    // usOnly also covers remote jobs: "Remote - Canada" is flagged remote but isn't US.
    if (prefs.usOnly) return isUsLocation(job.location, job.remote);
    return job.remote === true || locationRe.length === 0;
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
    const { includeRe, excludeRe } = compileTitlePatterns(prefs);
    const locationRe = prefs.locationAllow.map(p => new RegExp(p, 'i'));
    const maxAgeMs = prefs.maxAgeDays * 24 * 60 * 60 * 1000;

    const total = jobs.length;

    const compiled = { includeRe, excludeRe };
    let pool = jobs.filter(j => titleMatchesFilter(j.title, { includeRe, excludeRe: [] }));
    const afterTitleInclude = pool.length;

    pool = pool.filter(j => titleMatchesFilter(j.title, compiled));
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
