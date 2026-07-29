import { z } from 'zod';

export interface ScorableJob {
    id: string;
    title: string;
    companyName: string;
    descriptionText: string | null;
    descriptionHtml: string | null;
    firstSeenAt: Date;
}

/** A stage-1 survivor plus whatever score it already has cached, if any. */
export interface ScoringCandidate extends ScorableJob {
    reviewScore: number | null;
}

export const ScoreEntrySchema = z.object({
    jobId: z.string(),
    score: z.number().int().min(0).max(100),
    reason: z.string(),
});

export const ScoreResponseSchema = z.array(ScoreEntrySchema);

export type ScoreEntry = z.infer<typeof ScoreEntrySchema>;

export interface ScoringSummary {
    scored: number;
    unscored: number; // batches that failed parsing twice -- score stays null
    skippedAlreadyCached: number;
    skippedOverCap: number;
    avgScore: number | null;
    totalPromptTokens: number;
    totalCompletionTokens: number;
    hasUsageData: boolean;
}
