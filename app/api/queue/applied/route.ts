import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { markApplied } from '@/lib/queue/today';

export async function POST(request: NextRequest) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const jobIds: unknown = body.jobIds;
    if (!Array.isArray(jobIds) || !jobIds.every(id => typeof id === 'string') || jobIds.length > 1000) {
        return NextResponse.json({ error: 'jobIds must be an array of up to 1000 ids' }, { status: 400 });
    }
    await markApplied(session.userId, jobIds);
    return NextResponse.json({ ok: true });
}
