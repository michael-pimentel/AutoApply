import { z } from 'zod';
import { fetchJson, htmlToText, pLimit } from './http';
import type { AtsAdapter, NormalizedJob } from './types';

// Verified against live calls to
// https://api.smartrecruiters.com/v1/companies/BoschGroup/postings (list, paginated)
// and https://api.smartrecruiters.com/v1/companies/BoschGroup/postings/{id} (detail)
// on 2026-07-28. This is the one provider where the original spec's assumption of a
// single flat call is wrong: the list endpoint is metadata-only (id, title, location,
// department, employment type) -- it carries no description and no apply URL at all.
// Getting either requires a second GET per posting, to /postings/{id}, which returns
// `jobAd.sections` (a map of section-key -> {title, text} HTML blocks) and the real
// `applyUrl`/`postingUrl`. So this adapter fans out N detail requests after the list
// call, capped at 5 concurrent to stay polite. No salary field exists in either
// response shape for any posting we found.

const PAGE_SIZE = 100;

const SmartRecruitersListItemSchema = z.object({
    id: z.string(),
    name: z.string(),
    location: z
        .object({
            city: z.string().nullable().optional(),
            region: z.string().nullable().optional(),
            country: z.string().nullable().optional(),
            remote: z.boolean().optional(),
            fullLocation: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
    department: z.object({ label: z.string().optional() }).nullable().optional(),
    releasedDate: z.string().nullable().optional(),
});

const SmartRecruitersListResponseSchema = z.object({
    offset: z.number(),
    limit: z.number(),
    totalFound: z.number(),
    content: z.array(SmartRecruitersListItemSchema),
});

const SmartRecruitersDetailSchema = z.object({
    id: z.string(),
    postingUrl: z.string(),
    applyUrl: z.string().nullable().optional(),
    active: z.boolean().optional(),
    jobAd: z
        .object({
            sections: z.record(z.string(), z.object({ title: z.string().optional(), text: z.string().optional() })).optional(),
        })
        .nullable()
        .optional(),
});

type ListItem = z.infer<typeof SmartRecruitersListItemSchema>;
type Detail = z.infer<typeof SmartRecruitersDetailSchema>;

async function fetchAllListPages(token: string): Promise<ListItem[]> {
    const items: ListItem[] = [];
    let offset = 0;

    while (true) {
        const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(token)}/postings?limit=${PAGE_SIZE}&offset=${offset}`;
        const page = await fetchJson(url, SmartRecruitersListResponseSchema);
        items.push(...page.content);
        offset += page.content.length;
        if (page.content.length === 0 || offset >= page.totalFound) break;
    }

    return items;
}

function buildDescription(detail: Detail): { html: string | null; text: string | null } {
    const sections = Object.values(detail.jobAd?.sections ?? {});
    const html = sections
        .map(s => [s.title ? `<h3>${s.title}</h3>` : '', s.text ?? ''].join(''))
        .filter(Boolean)
        .join('\n');
    return { html: html || null, text: html ? htmlToText(html) : null };
}

function normalize(item: ListItem, detail: Detail): NormalizedJob {
    const description = buildDescription(detail);
    return {
        externalId: item.id,
        title: item.name,
        locationRaw: item.location?.fullLocation
            ?? ([item.location?.city, item.location?.region, item.location?.country].filter(Boolean).join(', ') || null),
        remote: item.location?.remote === true,
        descriptionHtml: description.html,
        descriptionText: description.text,
        applyUrl: detail.applyUrl ?? detail.postingUrl,
        department: item.department?.label ?? null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        postedAt: item.releasedDate ? new Date(item.releasedDate) : null,
    };
}

async function fetchJobs(token: string, wantTitle: (title: string) => boolean = () => true): Promise<NormalizedJob[]> {
    const all = await fetchAllListPages(token);
    // Details take one request per posting, and big employers list thousands. Only fetch
    // them for titles we'd keep; the rest are returned bare so ingest still knows they're open.
    const items = all.filter(item => wantTitle(item.name));
    const bare: Detail = { postingUrl: '' } as Detail;

    const details = await pLimit(5, items.map(item => async () => {
        const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(token)}/postings/${encodeURIComponent(item.id)}`;
        return fetchJson(url, SmartRecruitersDetailSchema);
    }));

    const unwanted = all.filter(item => !wantTitle(item.name))
        .map(item => normalize(item, { ...bare, postingUrl: `https://jobs.smartrecruiters.com/${encodeURIComponent(token)}/${item.id}` }));
    const wanted = items
        .map((item, i) => ({ item, detail: details[i] }))
        .filter(({ detail }) => detail.active !== false)
        .map(({ item, detail }) => normalize(item, detail));
    return [...wanted, ...unwanted];
}

export const smartrecruitersAdapter: AtsAdapter = { fetchJobs };
