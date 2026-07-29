import { htmlToText } from '../ats/http';
import type { ScorableJob } from './types';

const DESCRIPTION_CHARS = 1500;
const RESUME_CHARS = 6000;

export const SCORING_SYSTEM_PROMPT = `You are a career coach scoring how well a candidate's resume fits a batch of job postings.
Score each job 0-100 on genuine fit (skills, seniority level, role type match) -- not on company prestige.
Respond ONLY with a valid JSON array, no markdown fences, no commentary outside the JSON.`;

function truncatedDescription(job: ScorableJob): string {
    const raw = job.descriptionText ?? (job.descriptionHtml ? htmlToText(job.descriptionHtml) : '') ?? '';
    return raw.slice(0, DESCRIPTION_CHARS);
}

export function buildScoringPrompt(jobs: ScorableJob[], resumeText: string): string {
    const jobBlocks = jobs.map(j => `jobId: ${j.id}
Title: ${j.title}
Company: ${j.companyName}
Description: ${truncatedDescription(j)}`).join('\n---\n');

    return `Candidate resume:
---
${resumeText.slice(0, RESUME_CHARS)}
---

Score each of these ${jobs.length} jobs:
---
${jobBlocks}
---

Respond with a JSON array, one entry per job, in this exact shape:
[{"jobId": "<the jobId from above>", "score": <integer 0-100>, "reason": "<one sentence on why this fits or doesn't>"}]`;
}
