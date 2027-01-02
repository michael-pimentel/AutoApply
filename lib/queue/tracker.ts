import { existsSync } from 'node:fs';
import path from 'node:path';
import { ARTIFACT_DIR } from '../apply/launcher';
import { db } from '../db/db';

export interface TrackerRow {
    id: string;
    jobId: string | null;
    status: string;
    method: string | null;
    company: string;
    title: string;
    location: string | null;
    applyUrl: string | null;
    applyAts: string | null;
    isLocal: boolean;
    category: string | null;
    approvedAt: string | null;
    submittedAt: string | null;
    lastAttemptAt: string | null;
    attempts: number;
    errorMessage: string | null;
    needsInput: Array<{ key?: string; question: string; reason: string; options?: string[]; suggested?: string; field?: string }>;
    /** What the applier put in each field (or would have, for ones it held back). */
    answers: Array<{ question: string; answer: string; source: string; field?: string }>;
    hasScreenshot: boolean;
}

function parseList<T>(json: string | null): T[] {
    if (!json) return [];
    try { const v = JSON.parse(json); return Array.isArray(v) ? v : []; } catch { return []; }
}

export async function listApplications(userId: string): Promise<TrackerRow[]> {
    const apps = await db.application.findMany({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }],
        include: { job: { select: { title: true, location: true, applyUrl: true, applyAts: true, isLocal: true, category: true, company: { select: { name: true } } } } },
        take: 5000,
    });
    return apps.map(a => ({
        id: a.id,
        jobId: a.jobId,
        status: a.status,
        method: a.method,
        company: a.job?.company.name ?? '(job removed)',
        title: a.job?.title ?? '',
        location: a.job?.location ?? null,
        applyUrl: a.job?.applyUrl ?? null,
        applyAts: a.job?.applyAts ?? null,
        isLocal: a.job?.isLocal ?? false,
        category: a.job?.category ?? null,
        approvedAt: a.approvedAt?.toISOString() ?? null,
        submittedAt: a.submittedAt?.toISOString() ?? null,
        lastAttemptAt: a.lastAttemptAt?.toISOString() ?? null,
        attempts: a.attempts,
        errorMessage: a.errorMessage,
        needsInput: parseList(a.needsInput),
        answers: parseList(a.answersLog),
        hasScreenshot: !!a.screenshotPath && existsSync(path.join(ARTIFACT_DIR, path.basename(a.screenshotPath))),
    }));
}
