import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const session = await requireAuth();
    const { id } = await params;

    try {
        const application = await db.application.findUnique({
            where: { id },
        });

        if (!application || application.userId !== session.userId) {
            return NextResponse.json({ error: 'Application not found' }, { status: 404 });
        }

        await db.application.update({
            where: { id },
            data: {
                status: 'SUBMITTED',
                submittedAt: new Date(),
            },
        });

        // Redirect back to dashboard or applications list
        return NextResponse.redirect(new URL('/dashboard', request.url));

    } catch (error) {
        console.error('Submit error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
