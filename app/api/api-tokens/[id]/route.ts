import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';

/** Revokes a token (sets revokedAt; the row stays so the list shows what was revoked and when). */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    // Scoped by userId so one user can never revoke another user's token.
    const result = await db.apiToken.updateMany({
        where: { id, userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
    });
    if (result.count === 0) {
        return NextResponse.json({ error: 'Token not found or already revoked' }, { status: 404 });
    }
    return NextResponse.json({ revoked: true });
}
