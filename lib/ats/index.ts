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
};

/** Fetches and normalizes every open posting for one company, dispatched by its ATS provider. */
export async function fetchJobs(company: AtsCompanyRef): Promise<NormalizedJob[]> {
    return ADAPTERS[company.ats].fetchJobs(company.token);
}

export type { AtsAdapter, AtsCompanyRef, NormalizedJob } from './types';
export { pLimit } from './http';
