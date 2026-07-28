import { z } from 'zod';
import { fetchJson, htmlToText } from './http';
import type { AtsAdapter, NormalizedJob } from './types';

// Verified against a live call to https://api.lever.co/v0/postings/palantir?mode=json
// on 2026-07-28. Two things worth flagging against the original spec:
//  - The job title lives in a field called `text`, not `title`.
//  - The description is not one field -- it's split across `opening`/`description`/
//    `lists` (an array of labeled HTML sections, e.g. "What We Require")/`additional`.
//    Both HTML and *Plain variants are given directly, so no server-side stripping is
//    needed for descriptionText -- we still fall back to htmlToText for the `lists`
//    section bodies, which only ship an HTML `content` field, no plain counterpart.
// No salary/compensation field exists anywhere in this payload.
//
// NOTE: an empty array is a valid, non-error response -- Lever returns `[]` for both
// an unknown company slug and a real company with zero current openings. This adapter
// makes no attempt to distinguish the two; that's the ingest layer's job (Phase 4),
// after N consecutive empty/failed polls, not this adapter's.

const LeverListSchema = z.object({
    text: z.string(),
    content: z.string(),
});

const LeverJobSchema = z.object({
    id: z.string(),
    text: z.string(),
    categories: z.object({
        location: z.string().nullable().optional(),
        team: z.string().nullable().optional(),
    }),
    workplaceType: z.string().nullable().optional(),
    opening: z.string().nullable().optional(),
    openingPlain: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    descriptionPlain: z.string().nullable().optional(),
    lists: z.array(LeverListSchema).default([]),
    additional: z.string().nullable().optional(),
    additionalPlain: z.string().nullable().optional(),
    applyUrl: z.string(),
    createdAt: z.number(),
});

const LeverResponseSchema = z.array(LeverJobSchema);

type LeverResponse = z.infer<typeof LeverResponseSchema>;
type LeverJob = LeverResponse[number];

function buildDescriptionHtml(job: LeverJob): string | null {
    const parts = [
        job.opening,
        job.description,
        ...job.lists.map(l => `<h3>${l.text}</h3>${l.content}`),
        job.additional,
    ].filter((p): p is string => Boolean(p));
    return parts.length ? parts.join('\n') : null;
}

function buildDescriptionText(job: LeverJob): string | null {
    const parts = [
        job.openingPlain,
        job.descriptionPlain,
        ...job.lists.map(l => `${l.text}\n${htmlToText(l.content)}`),
        job.additionalPlain,
    ].filter((p): p is string => Boolean(p));
    return parts.length ? parts.join('\n\n') : null;
}

function normalize(job: LeverJob): NormalizedJob {
    return {
        externalId: job.id,
        title: job.text,
        locationRaw: job.categories.location ?? null,
        remote: (job.workplaceType ?? '').toLowerCase() === 'remote',
        descriptionHtml: buildDescriptionHtml(job),
        descriptionText: buildDescriptionText(job),
        applyUrl: job.applyUrl,
        department: job.categories.team ?? null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        postedAt: new Date(job.createdAt),
    };
}

async function fetchJobs(token: string): Promise<NormalizedJob[]> {
    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`;
    const data = await fetchJson<LeverResponse>(url, LeverResponseSchema);
    return data.map(normalize);
}

export const leverAdapter: AtsAdapter = { fetchJobs };
