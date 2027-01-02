import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { skipJobs, unskipJobs } from '@/lib/queue/today';

export async function POST(request: NextRequest) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const jobIds: unknown = body.jobIds;
    if (!Array.isArray(jobIds) || !jobIds.every(id => typeof id === 'string')) {
        return NextResponse.json({ error: 'jobIds must be a string array' }, { status: 400 });
    }
    if (body.undo === true) await unskipJobs(jobIds);
    else await skipJobs(jobIds);
    return NextResponse.json({ skipped: jobIds.length });
}
