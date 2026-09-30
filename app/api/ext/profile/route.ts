import { NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { withApiToken } from '@/lib/auth/api-token';
import { toExtensionProfile } from '@/lib/ext/profile';

export const GET = withApiToken(async (_request, { userId }) => {
    const [user, profile, baseResume] = await Promise.all([
        db.user.findUnique({ where: { id: userId }, select: { email: true } }),
        db.userProfile.findUnique({ where: { userId } }),
        db.resume.findFirst({ where: { userId, isBase: true }, select: { filename: true, content: true } }),
    ]);
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    return NextResponse.json(toExtensionProfile(user.email, profile, baseResume));
});
