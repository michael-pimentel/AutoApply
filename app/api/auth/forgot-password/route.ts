import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/db';
import { generateResetToken, RESET_TOKEN_TTL_MS } from '@/lib/auth/reset-token';
import { sendPasswordResetEmail } from '@/lib/auth/email';
import { clientIp, consumeRateLimits, RULES, tooManyRequests } from '@/lib/auth/rate-limit';

const forgotPasswordSchema = z.object({
    email: z.string().email('Invalid email address'),
});

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const validation = forgotPasswordSchema.safeParse(body);
        if (!validation.success) {
            return NextResponse.json({ error: validation.error.errors[0].message }, { status: 400 });
        }

        const { email } = validation.data;

        // Limited per email and per IP alike whether or not the account exists, so a 429
        // says nothing about which emails are registered.
        const ip = clientIp(request.headers);
        const limit = await consumeRateLimits([
            { rule: RULES.forgotPerEmail, id: email },
            { rule: RULES.forgotPerIp, id: ip },
        ]);
        if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

        const user = await db.user.findUnique({ where: { email } });

        // Always return the same response whether or not the account exists,
        // so this endpoint can't be used to enumerate registered emails.
        if (user) {
            const { rawToken, tokenHash } = generateResetToken();
            await db.user.update({
                where: { id: user.id },
                data: {
                    resetTokenHash: tokenHash,
                    resetTokenExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
                },
            });

            const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
            const resetUrl = `${baseUrl}/auth/reset-password?token=${rawToken}`;
            await sendPasswordResetEmail(email, resetUrl);
        }

        return NextResponse.json({ success: true, message: 'If that email is registered, a reset link has been sent.' });
    } catch (error) {
        console.error('Forgot-password error:', error);
        const msg = error instanceof Error ? error.message : 'Internal server error';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
