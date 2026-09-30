import type { AtsProvider } from '@prisma/client';
import { db as defaultDb } from '../db/db';

export interface JobRef {
    ats: AtsProvider;
    /** Board token, or null when only the job id is known (a Greenhouse board embedded on a company site). */
    token: string | null;
    externalId: string;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * The (ATS, board, job id) an application page URL points at, matching how lib/ats
 * stores externalId: Greenhouse's numeric job id, Lever's and Ashby's posting UUID.
 */
export function parseJobUrl(rawUrl: string): JobRef | null {
    let url: URL;
    try {
        url = new URL(rawUrl);
    } catch {
        return null;
    }
    const host = url.hostname.toLowerCase();
    const path = url.pathname;

    if (host.endsWith('greenhouse.io')) {
        const direct = path.match(/^\/([^/]+)\/jobs\/(\d+)/);
        if (direct && direct[1] !== 'embed') return { ats: 'GREENHOUSE', token: direct[1], externalId: direct[2] };
        // boards.greenhouse.io/embed/job_app?for=<board>&token=<job id>
        const jobId = url.searchParams.get('token');
        if (path.startsWith('/embed/') && jobId && /^\d+$/.test(jobId)) {
            return { ats: 'GREENHOUSE', token: url.searchParams.get('for'), externalId: jobId };
        }
        return null;
    }
    if (host === 'jobs.lever.co') {
        const m = path.match(new RegExp(`^/([^/]+)/(${UUID})`, 'i'));
        return m ? { ats: 'LEVER', token: m[1], externalId: m[2].toLowerCase() } : null;
    }
    if (host === 'jobs.ashbyhq.com') {
        const m = path.match(new RegExp(`^/([^/]+)/(${UUID})`, 'i'));
        return m ? { ats: 'ASHBY', token: m[1], externalId: m[2].toLowerCase() } : null;
    }
    // A Greenhouse board embedded on a company's own careers page carries ?gh_jid=<job id>.
    const ghJid = url.searchParams.get('gh_jid');
    if (ghJid && /^\d+$/.test(ghJid)) return { ats: 'GREENHOUSE', token: null, externalId: ghJid };
    return null;
}

export interface ResolvedJob {
    id: string;
    title: string;
    companyName: string;
    descriptionText: string | null;
}

const JOB_SELECT = { id: true, title: true, descriptionText: true, company: { select: { name: true } } } as const;

function shape(job: { id: string; title: string; descriptionText: string | null; company: { name: string } } | null): ResolvedJob | null {
    return job ? { id: job.id, title: job.title, companyName: job.company.name, descriptionText: job.descriptionText } : null;
}

/** Finds the Job an extension request is about, by our id or by the page URL. Null when we don't have it. */
export async function resolveJob(
    input: { jobId?: string | null; jobUrl?: string | null },
    db = defaultDb
): Promise<ResolvedJob | null> {
    if (input.jobId) {
        return shape(await db.job.findUnique({ where: { id: input.jobId }, select: JOB_SELECT }));
    }
    const ref = input.jobUrl ? parseJobUrl(input.jobUrl) : null;
    if (!ref) return null;

    return shape(await db.job.findFirst({
        where: {
            externalId: ref.externalId,
            company: {
                ats: ref.ats,
                ...(ref.token ? { token: { equals: ref.token, mode: 'insensitive' as const } } : {}),
            },
        },
        select: JOB_SELECT,
    }));
}
