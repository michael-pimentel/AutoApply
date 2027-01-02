import type { AtsProvider } from '@prisma/client';
import { greenhouseAdapter } from './greenhouse';
import { leverAdapter } from './lever';
import { ashbyAdapter } from './ashby';
import { smartrecruitersAdapter } from './smartrecruiters';
import { recruiteeAdapter } from './recruitee';
import type { AtsAdapter, AtsCompanyRef, NormalizedJob } from './types';

const ADAPTERS: Record<AtsProvider, AtsAdapter> = {
    GREENHOUSE: greenhouseAdapter,
    LEVER: leverAdapter,
    ASHBY: ashbyAdapter,
    SMARTRECRUITERS: smartrecruitersAdapter,
    RECRUITEE: recruiteeAdapter,
    // Never polled (lib/ingest.ts skips them): FEED rows come from listing feeds, and
    // Workday boards aren't supported yet.
    FEED: { fetchJobs: async () => { throw new Error('FEED companies are not polled'); } },
    WORKDAY: { fetchJobs: async () => { throw new Error('Workday polling is not implemented'); } },
};

/** Fetches and normalizes every open posting for one company, dispatched by its ATS provider. */
export async function fetchJobs(company: AtsCompanyRef, wantTitle?: (title: string) => boolean): Promise<NormalizedJob[]> {
    return ADAPTERS[company.ats].fetchJobs(company.token, wantTitle);
}

export type { AtsAdapter, AtsCompanyRef, NormalizedJob } from './types';
export { pLimit } from './http';
