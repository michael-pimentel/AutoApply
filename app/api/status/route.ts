import { NextResponse } from 'next/server';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';
import { ARTIFACT_DIR } from '@/lib/apply/launcher';

/** What the status bar shows: today's numbers, and how the job pull is going. */
export async function GET() {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const mine = { userId: session.userId };
    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
    const [appliedToday, appliedTotal, profile, resume] = await Promise.all([
        db.application.count({ where: { ...mine, status: 'SUBMITTED', submittedAt: { gte: startOfDay } } }),
        db.application.count({ where: { ...mine, status: 'SUBMITTED' } }),
        db.userProfile.findUnique({ where: mine, select: { workAuthorization: true, requireSponsorship: true, willingToRelocate: true, over18: true } }),
        db.resume.count({ where: { ...mine, isBase: true } }),
    ]);
    let pull: { lastIngest?: string; newJobs?: number; pulling?: boolean; step?: string; failed?: boolean } = {};
    try { pull = JSON.parse(readFileSync(path.join(ARTIFACT_DIR, 'daily-state.json'), 'utf8')); } catch { /* no pull yet */ }
    const missing = [
        !resume && 'a resume',
        !profile?.workAuthorization && 'work authorization',
        !profile?.requireSponsorship && 'visa sponsorship',
        !profile?.willingToRelocate && 'relocation',
        !profile?.over18 && 'over 18',
    ].filter(Boolean);
    return NextResponse.json({ appliedToday, appliedTotal, missing, pull });
}
