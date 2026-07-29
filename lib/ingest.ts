import type { AtsProvider, Company } from '@prisma/client';
import { db as defaultDb } from './db/db';
import { fetchJobs, pLimit } from './ats';
import { computeHeuristicScore, extractResumeKeywords } from './filter/heuristic';
import { getResumeText } from './scoring/get-resume-text';

const CONCURRENCY = 5;
const MAX_CONSECUTIVE_FAILURES = 3;

/**
 * Best-effort resume keywords for the (single) user, for ingest-time heuristic
 * scoring. Falls back to [] if there's no user/resume yet -- ingest should never
 * fail just because a resume hasn't been uploaded; jobs just score conservatively
 * (target-role-title signal only) until one exists.
 */
export async function getResumeKeywordsForIngest(): Promise<string[]> {
    try {
        const user = await defaultDb.user.findFirst();
        if (!user) return [];
        const resumeText = await getResumeText(user.id);
        return extractResumeKeywords(resumeText);
    } catch {
        return [];
    }
}

export interface IngestSummary {
    companiesPolled: number;
    jobsNew: number;
    jobsUpdated: number;
    jobsClosed: number;
    companiesFailed: number;
    companiesDeactivated: number;
    errors: Array<{ company: string; ats: AtsProvider; token: string; message: string }>;
}

/**
 * The slice of PrismaClient runIngest actually touches. Letting tests inject an
 * in-memory fake here is what makes the idempotency/close-on-failure guarantees
 * below testable without hitting the real database.
 */
export interface IngestDb {
    company: {
        findMany(args: {
            where: { active: true };
            orderBy: { lastPolledAt: { sort: 'asc'; nulls: 'first' } };
        }): Promise<Company[]>;
        update(args: { where: { id: string }; data: Partial<Company> }): Promise<unknown>;
    };
    job: {
        findMany(args: { where: { companyId: string }; select: { externalId: true } }): Promise<Array<{ externalId: string }>>;
        upsert(args: {
            where: { companyId_externalId: { companyId: string; externalId: string } };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
        }): Promise<{ id: string }>;
        updateMany(args: {
            where: { companyId: string; externalId: { notIn: string[] }; closedAt: null };
            data: { closedAt: Date };
        }): Promise<{ count: number }>;
    };
    jobReview: {
        upsert(args: {
            where: { jobId: string };
            create: { jobId: string; status: 'NEW'; heuristicScore: number };
            update: { heuristicScore: number };
        }): Promise<unknown>;
    };
}

async function pollCompany(db: IngestDb, company: Company, resumeKeywords: string[], summary: IngestSummary): Promise<void> {
    let jobs;
    try {
        jobs = await fetchJobs({ ats: company.ats, token: company.token });
    } catch (err) {
        summary.companiesFailed++;
        const message = err instanceof Error ? err.message : String(err);
        summary.errors.push({ company: company.name, ats: company.ats, token: company.token, message });

        const failCount = company.failCount + 1;
        const shouldDeactivate = failCount >= MAX_CONSECUTIVE_FAILURES;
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

    const existing = await db.job.findMany({ where: { companyId: company.id }, select: { externalId: true } });
    const existingIds = new Set(existing.map(j => j.externalId));

    for (const job of jobs) {
        if (existingIds.has(job.externalId)) summary.jobsUpdated++;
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
        };

        const upserted = await db.job.upsert({
            where: { companyId_externalId: { companyId: company.id, externalId: job.externalId } },
            create: { companyId: company.id, externalId: job.externalId, ...fields },
            // Re-appearing after being closed means it's open again -- un-close it.
            // firstSeenAt and the JobReview relation are never touched here.
            update: { ...fields, closedAt: null },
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
}

export async function runIngest(options: RunIngestOptions = {}): Promise<IngestSummary> {
    const db = options.db ?? (defaultDb as unknown as IngestDb);
    const resumeKeywords = options.resumeKeywords ?? [];

    const companies = await db.company.findMany({
        where: { active: true },
        orderBy: { lastPolledAt: { sort: 'asc', nulls: 'first' } },
    });

    const summary: IngestSummary = {
        companiesPolled: companies.length,
        jobsNew: 0,
        jobsUpdated: 0,
        jobsClosed: 0,
        companiesFailed: 0,
        companiesDeactivated: 0,
        errors: [],
    };

    // Each company's poll is wrapped in its own try/catch inside pollCompany, so one
    // slow/broken company can never abort the rest of the run.
    const tasks = companies.map(company => () => pollCompany(db, company, resumeKeywords, summary));
    await pLimit(CONCURRENCY, tasks);

    return summary;
}
