import type { AtsProvider } from '@prisma/client';

/** One (provider, token) pair found by a source, before dedup/upsert. */
export interface SeedToken {
    provider: AtsProvider;
    token: string;
    /** Display name if the source actually has one; null if we'll have to humanize the token instead. */
    companyName: string | null;
    /** Where this token was found -- for traceability, not stored on Company. */
    sourceUrl: string;
}

/** A place to discover (provider, token) pairs from. Add a new one by writing a file and registering it in index.ts. */
export interface CompanySource {
    name: string;
    fetch(): Promise<SeedToken[]>;
}
