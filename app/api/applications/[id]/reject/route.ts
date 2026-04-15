import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await requireAuth();
        const { id } = await params;

        const application = await db.application.findUnique({
            where: { id },
        });

        if (!application) {
            return NextResponse.json({ error: 'Application not found' }, { status: 404 });
        }

        if (application.userId !== session.userId) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        await db.application.update({
            where: { id },
            data: { status: 'REJECTED' },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Reject error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
