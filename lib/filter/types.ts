import type { JobReviewStatus } from '@prisma/client';

/** The slice of a Job (plus its company name and review status) Stage 1 needs to decide. */
export interface FilterableJob {
    id: string;
    title: string;
    location: string | null;
    remote: boolean;
    firstSeenAt: Date; // when OUR ingest first saw it -- not when the job was posted
    postedAt: Date | null; // when the ATS says it was posted; not every provider reports this
    companyName: string;
    reviewStatus: JobReviewStatus | null; // null = no JobReview row yet
    salaryMin: number | null;
    salaryMax: number | null;
}

export interface FilterPrefsInput {
    titleIncludePatterns: string[];
    titleExcludePatterns: string[];
    excludeSeniorityPatterns: string[];
    locationAllow: string[];
    usOnly: boolean;
    remoteOnly: boolean;
    maxAgeDays: number;
    minSalary: number | null;
}

export interface FunnelCounts {
    total: number;
    afterTitleInclude: number;
    afterTitleExclude: number;
    afterLocation: number;
    afterAge: number;
    final: number;
}

export interface Stage1Result<T extends FilterableJob = FilterableJob> {
    survivors: T[];
    funnel: FunnelCounts;
}
