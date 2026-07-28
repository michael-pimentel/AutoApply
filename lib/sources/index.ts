import { simplifySource } from './simplify';
import type { CompanySource } from './types';

// Add a new token source by writing a file next to simplify.ts and adding it here.
// Nothing else -- the seeder and ingest layers don't need to know sources exist.
export const COMPANY_SOURCES: CompanySource[] = [
    simplifySource,
];

export type { CompanySource, SeedToken } from './types';
