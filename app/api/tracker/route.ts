import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { listApplications } from '@/lib/queue/tracker';
import { applierRunning } from '@/lib/apply/launcher';

export async function GET() {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ applications: await listApplications(session.userId), applier: applierRunning() });
}
