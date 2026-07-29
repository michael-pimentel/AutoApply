import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/db';
import { hashPassword, validatePassword } from '@/lib/auth/password';
import { hashResetToken } from '@/lib/auth/reset-token';
import { createSession } from '@/lib/auth/session';

const resetPasswordSchema = z.object({
    token: z.string().min(1, 'Missing reset token'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
});

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const validation = resetPasswordSchema.safeParse(body);
        if (!validation.success) {
            return NextResponse.json({ error: validation.error.errors[0].message }, { status: 400 });
        }

        const { token, password } = validation.data;

        const passwordValidation = validatePassword(password);
        if (!passwordValidation.valid) {
            return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 });
        }

        const tokenHash = hashResetToken(token);
        const user = await db.user.findUnique({ where: { resetTokenHash: tokenHash } });

        if (!user || !user.resetTokenExpiresAt || user.resetTokenExpiresAt < new Date()) {
            return NextResponse.json({ error: 'This reset link is invalid or has expired.' }, { status: 400 });
        }

        const passwordHash = await hashPassword(password);
        await db.user.update({
            where: { id: user.id },
            data: { passwordHash, resetTokenHash: null, resetTokenExpiresAt: null },
        });

        await createSession(user.id, user.email);

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Reset-password error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
