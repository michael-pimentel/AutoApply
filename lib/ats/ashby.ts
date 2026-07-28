import { z } from 'zod';
import { fetchJson } from './http';
import type { AtsAdapter, NormalizedJob } from './types';

// Verified against a live call to
// https://api.ashbyhq.com/posting-api/job-board/ramp?includeCompensation=true
// on 2026-07-28. Matches the original spec closely. Quirks found in the real payload:
//  - `title` sometimes has stray leading whitespace (e.g. " Security Engineer, Cloud") -- trimmed.
//  - Ashby already computes `isRemote` for you; we trust it over parsing `workplaceType`
//    ourselves, falling back to workplaceType === 'Remote' only if isRemote is absent.
//  - Compensation, when present, is real structured data (compensationTiers with a
//    Salary-typed component carrying minValue/maxValue/currencyCode) -- confident enough
//    to populate salaryMin/salaryMax/salaryCurrency directly, unlike the other providers.

const AshbyCompensationComponentSchema = z.object({
    compensationType: z.string(),
    currencyCode: z.string().nullable().optional(),
    minValue: z.number().nullable().optional(),
    maxValue: z.number().nullable().optional(),
});

const AshbyJobSchema = z.object({
    id: z.string(),
    title: z.string(),
    department: z.string().nullable().optional(),
    location: z.string().nullable().optional(),
    isListed: z.boolean(),
    isRemote: z.boolean().nullable().optional(),
    workplaceType: z.string().nullable().optional(),
    publishedAt: z.string().nullable().optional(),
    applyUrl: z.string(),
    descriptionHtml: z.string().nullable().optional(),
    descriptionPlain: z.string().nullable().optional(),
    compensation: z
        .object({
            summaryComponents: z.array(AshbyCompensationComponentSchema).default([]),
        })
        .nullable()
        .optional(),
});

const AshbyResponseSchema = z.object({
    jobs: z.array(AshbyJobSchema),
});

type AshbyResponse = z.infer<typeof AshbyResponseSchema>;
type AshbyJob = AshbyResponse['jobs'][number];

function extractSalary(job: AshbyJob): Pick<NormalizedJob, 'salaryMin' | 'salaryMax' | 'salaryCurrency'> {
    const salaryComponent = job.compensation?.summaryComponents.find(c => c.compensationType === 'Salary');
    if (!salaryComponent || salaryComponent.minValue == null || salaryComponent.maxValue == null) {
        return { salaryMin: null, salaryMax: null, salaryCurrency: null };
    }
    return {
        salaryMin: salaryComponent.minValue,
        salaryMax: salaryComponent.maxValue,
        salaryCurrency: salaryComponent.currencyCode ?? null,
    };
}

function normalize(job: AshbyJob): NormalizedJob {
    return {
        externalId: job.id,
        title: job.title.trim(),
        locationRaw: job.location ?? null,
        remote: job.isRemote ?? job.workplaceType === 'Remote',
        descriptionHtml: job.descriptionHtml ?? null,
        descriptionText: job.descriptionPlain ?? null,
        applyUrl: job.applyUrl,
        department: job.department ?? null,
        postedAt: job.publishedAt ? new Date(job.publishedAt) : null,
        ...extractSalary(job),
    };
}

async function fetchJobs(token: string): Promise<NormalizedJob[]> {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}?includeCompensation=true`;
    const data = await fetchJson<AshbyResponse>(url, AshbyResponseSchema);
    return data.jobs.filter(j => j.isListed).map(normalize);
}

export const ashbyAdapter: AtsAdapter = { fetchJobs };
