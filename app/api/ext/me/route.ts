import { NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { withApiToken } from '@/lib/auth/api-token';

// Lets the extension popup confirm a pasted token works before the user relies on it.
export const GET = withApiToken(async (_request, { userId }) => {
    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    return NextResponse.json({ email: user.email });
});
