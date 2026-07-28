import { z } from 'zod';
import { fetchJson, decodeHtmlEntities, htmlToText } from './http';
import type { AtsAdapter, NormalizedJob } from './types';

// Verified against a live call to https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true
// on 2026-07-28. Two things the original spec got wrong:
//  - `content` is HTML-*entity-encoded* HTML (e.g. "&lt;h2&gt;"), not raw HTML.
//  - `departments` is embedded directly on each job when content=true -- no separate
//    /departments call or jobId->department map is needed.
// There is no structured remote/salary field anywhere in this payload.

const GreenhouseJobSchema = z.object({
    id: z.number(),
    title: z.string(),
    absolute_url: z.string(),
    location: z.object({ name: z.string().nullable() }).nullable(),
    content: z.string().nullable(),
    departments: z.array(z.object({ name: z.string() })).default([]),
    first_published: z.string().nullable(),
});

const GreenhouseResponseSchema = z.object({
    jobs: z.array(GreenhouseJobSchema),
});

const REMOTE_PATTERN = /remote/i;

type GreenhouseResponse = z.infer<typeof GreenhouseResponseSchema>;
type GreenhouseJob = GreenhouseResponse['jobs'][number];

function normalize(job: GreenhouseJob): NormalizedJob {
    const locationRaw = job.location?.name ?? null;
    const descriptionHtml = job.content ? decodeHtmlEntities(job.content) : null;

    return {
        externalId: String(job.id),
        title: job.title,
        locationRaw,
        remote: locationRaw ? REMOTE_PATTERN.test(locationRaw) : false,
        descriptionHtml,
        descriptionText: descriptionHtml ? htmlToText(descriptionHtml) : null,
        applyUrl: job.absolute_url,
        department: job.departments[0]?.name ?? null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        postedAt: job.first_published ? new Date(job.first_published) : null,
    };
}

async function fetchJobs(token: string): Promise<NormalizedJob[]> {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`;
    const data = await fetchJson<GreenhouseResponse>(url, GreenhouseResponseSchema);
    return data.jobs.map(normalize);
}

export const greenhouseAdapter: AtsAdapter = { fetchJobs };
