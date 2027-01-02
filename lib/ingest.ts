import type { AtsProvider, Company } from '@prisma/client';
import { db as defaultDb } from './db/db';
import { fetchJobs, pLimit } from './ats';
import { computeHeuristicScore, extractResumeKeywords } from './filter/heuristic';
import { getResumeText } from './scoring/get-resume-text';
import { compileTitlePatterns, titleMatchesFilter, type CompiledTitlePatterns } from './filter/stage1';
import { DEFAULT_FILTER_PREFS } from './filter/defaults';
import { getOwnerUser } from './auth/owner';
import { detectApplyAts } from './ats/apply-ats';
import { isLocalLocation } from './filter/local';
import { minYearsRequired } from './filter/experience';
import { studentsOnly } from './filter/eligibility';

/** "internship" / "newgrad" from the title alone; null when the title doesn't say. */
export function categorizeTitle(title: string): 'internship' | 'newgrad' | null {
    if (/\bintern(?!al\b|ational)|\bco-?op\b|\bapprentice/i.test(title)) return 'internship';
    if (/new\s*grad|\bgraduate\b|entry[\s-]level|early[\s-]career|\bjunior\b|\bjr\.?\s|\bassociate\b|\buniversity\b|\b(?:engineer|developer|swe)\s+(?:i|1)\b(?!\s*i)/i.test(title)) return 'newgrad';
    return null;
}

const CONCURRENCY = 10;
const MAX_CONSECUTIVE_FAILURES = 3;

/**
 * Best-effort resume keywords for the owner (OWNER_EMAIL), for ingest-time heuristic
 * scoring. Falls back to [] if there's no resume yet -- ingest should never fail just
 * because a resume hasn't been uploaded; jobs just score conservatively (target-role-
 * title signal only) until one exists. A missing owner DOES throw: that's a
 * misconfigured deploy, not a missing resume.
 */
export async function getResumeKeywordsForIngest(): Promise<string[]> {
    const owner = await getOwnerUser();
    try {
        const resumeText = await getResumeText(owner.id);
        return extractResumeKeywords(resumeText);
    } catch {
        return [];
    }
}

/**
 * Compiles the owner's current title include/exclude patterns into ingest-time
 * matchers -- so the database only ever stores jobs the owner actually wants to see,
 * instead of every open role from every seeded company. Falls back to the built-in
 * defaults if the owner has no prefs row yet. Throws (rather than ingesting
 * unfiltered) if the owner can't be resolved.
 */
export async function getTitleFilterForIngest(): Promise<CompiledTitlePatterns> {
    const owner = await getOwnerUser();
    const prefs = await defaultDb.userFilterPrefs.findUnique({ where: { userId: owner.id } });
    return compileTitlePatterns(prefs ?? DEFAULT_FILTER_PREFS);
}

export interface IngestSummary {
    companiesPolled: number;
    jobsNew: number;
    jobsUpdated: number;
    jobsClosed: number;
    /** Fetched from the ATS but never stored because the title didn't match the filter. */
    jobsSkipped: number;
    /** Previously stored, now hidden (filteredOut = true) because it no longer matches
     *  the (possibly since changed) title filter. Hidden, never deleted. */
    jobsFilteredOut: number;
    companiesFailed: number;
    companiesDeactivated: number;
    errors: Array<{ company: string; ats: AtsProvider; token: string; message: string }>;
}

/**
 * The slice of PrismaClient runIngest actually touches. Letting tests inject an
 * in-memory fake here is what makes the idempotency/close-on-failure guarantees
 * below testable without hitting the real database.
 *
 * There is deliberately no job.delete here: ingest never removes a job row. Jobs
 * missing from a feed get closedAt; jobs failing the title filter get filteredOut.
 * Either way the row -- and its review, LLM score, and applications -- survives.
 */
export interface IngestDb {
    company: {
        findMany(args: {
            where: { active: true; ats: { notIn: AtsProvider[] } };
            orderBy: { lastPolledAt: { sort: 'asc'; nulls: 'first' } };
        }): Promise<Company[]>;
        update(args: { where: { id: string }; data: Partial<Company> }): Promise<unknown>;
    };
    job: {
        findMany(args: {
            where: { companyId: string };
            select: { id: true; externalId: true; filteredOut: true };
        }): Promise<Array<{ id: string; externalId: string; filteredOut: boolean }>>;
        upsert(args: {
            where: { companyId_externalId: { companyId: string; externalId: string } };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
            select: { id: true };
        }): Promise<{ id: string }>;
        updateMany(args: {
            where: { companyId: string; externalId: { notIn: string[] }; closedAt: null };
            data: { closedAt: Date };
        }): Promise<{ count: number }>;
        update(args: { where: { id: string }; data: { filteredOut: boolean } }): Promise<unknown>;
    };
    jobReview: {
        upsert(args: {
            where: { jobId: string };
            create: { jobId: string; status: 'NEW'; heuristicScore: number };
            update: { heuristicScore: number };
        }): Promise<unknown>;
    };
}

async function pollCompany(
    db: IngestDb,
    company: Company,
    resumeKeywords: string[],
    titleFilter: CompiledTitlePatterns | undefined,
    summary: IngestSummary
): Promise<void> {
    let jobs;
    try {
        jobs = await fetchJobs(
            { ats: company.ats, token: company.token },
            titleFilter ? title => titleMatchesFilter(title, titleFilter) : undefined,
        );
    } catch (err) {
        summary.companiesFailed++;
        const message = err instanceof Error ? err.message : String(err);
        summary.errors.push({ company: company.name, ats: company.ats, token: company.token, message });

        // "Too many requests" is about us, not the board: it must never switch a good board off.
        const failCount = company.failCount + (/HTTP 429/.test(message) ? 0 : 1);
        const shouldDeactivate = failCount > company.failCount && failCount >= MAX_CONSECUTIVE_FAILURES;
        if (shouldDeactivate) summary.companiesDeactivated++;

        // Update lastPolledAt so a persistently-broken company still rotates to the
        // back of the "ordered by lastPolledAt ascending" queue -- but leave lastOkAt
        // and every existing job's closedAt untouched. A failed fetch carries no
        // information about whether the company's jobs are still open.
        await db.company.update({
            where: { id: company.id },
            data: { lastPolledAt: new Date(), failCount, ...(shouldDeactivate ? { active: false } : {}) },
        });
        return;
    }

    const existing = await db.job.findMany({
        where: { companyId: company.id },
        select: { id: true, externalId: true, filteredOut: true },
    });
    const existingByExternalId = new Map(existing.map(j => [j.externalId, j]));

    for (const job of jobs) {
        const matches = !titleFilter || titleMatchesFilter(job.title, titleFilter);

        if (!matches) {
            // A new non-matching job is simply not stored. One already stored from before
            // the filter changed is hidden, not deleted -- the next scan un-hides it if the
            // filter widens again.
            const existingJob = existingByExternalId.get(job.externalId);
            if (!existingJob) {
                summary.jobsSkipped++;
            } else if (!existingJob.filteredOut) {
                await db.job.update({ where: { id: existingJob.id }, data: { filteredOut: true } });
                summary.jobsFilteredOut++;
            }
            continue;
        }

        if (existingByExternalId.has(job.externalId)) summary.jobsUpdated++;
        else summary.jobsNew++;

        const fields = {
            title: job.title,
            location: job.locationRaw,
            remote: job.remote,
            descriptionHtml: job.descriptionHtml,
            descriptionText: job.descriptionText,
            applyUrl: job.applyUrl,
            department: job.department,
            salaryMin: job.salaryMin,
            salaryMax: job.salaryMax,
            salaryCurrency: job.salaryCurrency,
            postedAt: job.postedAt,
            applyAts: detectApplyAts(job.applyUrl) === 'OTHER' ? company.ats : detectApplyAts(job.applyUrl),
            category: categorizeTitle(job.title),
            isLocal: isLocalLocation(job.locationRaw),
            minYears: minYearsRequired(job.descriptionText),
            studentsOnly: studentsOnly(job.descriptionText),
        };

        const upserted = await db.job.upsert({
            where: { companyId_externalId: { companyId: company.id, externalId: job.externalId } },
            create: { companyId: company.id, externalId: job.externalId, ...fields },
            // Re-appearing after being closed means it's open again -- un-close it, and
            // matching the filter again un-hides it. firstSeenAt and the JobReview
            // relation are never touched here.
            update: { ...fields, closedAt: null, filteredOut: false },
            // Only the id is used. Without a select Prisma returns the whole row, including
            // both description columns -- ~14 KB per job, every job, every run, all of it
            // counted against the hosted database's monthly egress.
            select: { id: true },
        });

        // Heuristic scoring happens HERE, at ingest time, not lazily when someone loads
        // the triage page -- the page should only ever read a precomputed score. It's
        // free/instant to compute; the only real cost is the write, and this only
        // touches jobs that were actually new/updated in this run, not the whole table.
        const heuristicScore = computeHeuristicScore(resumeKeywords, { title: job.title, descriptionText: job.descriptionText });
        await db.jobReview.upsert({
            where: { jobId: upserted.id },
            create: { jobId: upserted.id, status: 'NEW', heuristicScore },
            update: { heuristicScore },
        });
    }

    // Only a successful fetch gets to close jobs -- this runs even when `jobs` is an
    // empty array, because an empty array from a successful fetch is a real signal
    // ("this company currently has zero open roles"), not a failure.
    const presentIds = jobs.map(j => j.externalId);
    const closed = await db.job.updateMany({
        where: { companyId: company.id, externalId: { notIn: presentIds }, closedAt: null },
        data: { closedAt: new Date() },
    });
    summary.jobsClosed += closed.count;

    await db.company.update({
        where: { id: company.id },
        data: { lastPolledAt: new Date(), lastOkAt: new Date(), failCount: 0 },
    });
}

export interface RunIngestOptions {
    db?: IngestDb;
    /** Pre-extracted resume keywords (see lib/filter/heuristic.ts) for scoring new/updated
     *  jobs as they're ingested. Omit (or pass []) to skip heuristic scoring entirely. */
    resumeKeywords?: string[];
    /** Compiled title include/exclude patterns (see getTitleFilterForIngest). Omit to
     *  store every fetched job unfiltered -- used by tests that don't care about title
     *  matching so their generic fixture titles don't need to be engineering roles. */
    titleFilter?: CompiledTitlePatterns;
}

export async function runIngest(options: RunIngestOptions = {}): Promise<IngestSummary> {
    const db = options.db ?? (defaultDb as unknown as IngestDb);
    const resumeKeywords = options.resumeKeywords ?? [];
    const titleFilter = options.titleFilter;

    const companies = await db.company.findMany({
        // FEED companies hold listings from a feed (lib/sources/listing-feed.ts); there's
        // no board to poll. WORKDAY boards are polled by lib/sources/local.ts instead.
        where: { active: true, ats: { notIn: ['FEED', 'WORKDAY'] } },
        orderBy: { lastPolledAt: { sort: 'asc', nulls: 'first' } },
    });

    const summary: IngestSummary = {
        companiesPolled: companies.length,
        jobsNew: 0,
        jobsUpdated: 0,
        jobsClosed: 0,
        jobsSkipped: 0,
        jobsFilteredOut: 0,
        companiesFailed: 0,
        companiesDeactivated: 0,
        errors: [],
    };

    // Each company's poll is wrapped in its own try/catch inside pollCompany, so one
    // slow/broken company can never abort the rest of the run.
    const tasks = companies.map(company => () => pollCompany(db, company, resumeKeywords, titleFilter, summary));
    await pLimit(CONCURRENCY, tasks);

    return summary;
}
