import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { openJobs } from '@/lib/queue/today';
import { startApplier } from '@/lib/apply/launcher';

export async function POST(request: NextRequest) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const jobIds: unknown = body.jobIds;
    if (!Array.isArray(jobIds) || !jobIds.every(id => typeof id === 'string') || jobIds.length > 1000) {
        return NextResponse.json({ error: 'jobIds must be an array of up to 1000 ids' }, { status: 400 });
    }
    const result = await openJobs(session.userId, jobIds);
    if (result.opening) startApplier();
    return NextResponse.json(result);
}
