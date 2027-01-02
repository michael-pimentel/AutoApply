import type { AtsProvider } from '@prisma/client';

/** ATS-agnostic shape every adapter normalizes its provider's payload into. */
export interface NormalizedJob {
    externalId: string;
    title: string;
    locationRaw: string | null;
    remote: boolean;
    descriptionHtml: string | null;
    descriptionText: string | null;
    applyUrl: string;
    department: string | null;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryCurrency: string | null;
    postedAt: Date | null;
}

/** Minimal company reference an adapter needs -- just enough to know which board to hit. */
export interface AtsCompanyRef {
    ats: AtsProvider;
    token: string;
}

export interface AtsAdapter {
    /** Fetch and normalize every open posting for the given board token/slug. */
    fetchJobs(token: string, wantTitle?: (title: string) => boolean): Promise<NormalizedJob[]>;
}
