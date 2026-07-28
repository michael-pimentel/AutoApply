import { z } from 'zod';
import { fetchJson, htmlToText } from './http';
import type { AtsAdapter, NormalizedJob } from './types';

// Verified against a live call to https://greatminds.recruitee.com/api/offers/
// on 2026-07-28. Matches the spec well. Notes:
//  - The description is split across two HTML fields, `description` and `requirements`
//    -- concatenated for descriptionHtml/descriptionText.
//  - `careers_apply_url` is the real "start an application" link; `careers_url` is just
//    the listing page. We prefer the former and fall back to the latter.
//  - `salary` is a structured {min,max,currency,period} object, but on every posting we
//    saw it was null even when a range was written out in the requirements text (e.g.
//    "$45,000-$48,000"). We only trust the structured field -- we do not regex the
//    free text, per "leave null rather than guessing".
//  - `published_at` is formatted like "2026-07-23 18:07:51 UTC" (space, not "T"); this
//    parses correctly with `new Date()` in Node/V8 without any special-casing.

const RecruiteeOfferSchema = z.object({
    id: z.number(),
    title: z.string(),
    description: z.string().nullable().optional(),
    requirements: z.string().nullable().optional(),
    location: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    state_name: z.string().nullable().optional(),
    country: z.string().nullable().optional(),
    remote: z.boolean().optional(),
    department: z.string().nullable().optional(),
    careers_url: z.string(),
    careers_apply_url: z.string().nullable().optional(),
    published_at: z.string().nullable().optional(),
    salary: z
        .object({
            min: z.number().nullable(),
            max: z.number().nullable(),
            currency: z.string().nullable(),
        })
        .nullable()
        .optional(),
    status: z.string(),
});

const RecruiteeResponseSchema = z.object({
    offers: z.array(RecruiteeOfferSchema),
});

type Offer = z.infer<typeof RecruiteeOfferSchema>;

function buildDescription(offer: Offer): { html: string | null; text: string | null } {
    const html = [offer.description, offer.requirements].filter((p): p is string => Boolean(p)).join('\n');
    return { html: html || null, text: html ? htmlToText(html) : null };
}

function normalize(offer: Offer): NormalizedJob {
    const description = buildDescription(offer);
    return {
        externalId: String(offer.id),
        title: offer.title,
        locationRaw: offer.location
            ?? ([offer.city, offer.state_name, offer.country].filter(Boolean).join(', ') || null),
        remote: offer.remote === true,
        descriptionHtml: description.html,
        descriptionText: description.text,
        applyUrl: offer.careers_apply_url ?? offer.careers_url,
        department: offer.department ?? null,
        salaryMin: offer.salary?.min ?? null,
        salaryMax: offer.salary?.max ?? null,
        salaryCurrency: offer.salary?.currency ?? null,
        postedAt: offer.published_at ? new Date(offer.published_at) : null,
    };
}

async function fetchJobs(token: string): Promise<NormalizedJob[]> {
    const url = `https://${encodeURIComponent(token)}.recruitee.com/api/offers/`;
    const data = await fetchJson(url, RecruiteeResponseSchema);
    return data.offers.filter(o => o.status === 'published').map(normalize);
}

export const recruiteeAdapter: AtsAdapter = { fetchJobs };
