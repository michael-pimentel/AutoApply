import { NextRequest, NextResponse, after } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/db';
import { generateResetToken, RESET_TOKEN_TTL_MS } from '@/lib/auth/reset-token';
import { sendPasswordResetEmail } from '@/lib/auth/email';
import { clientIp, consumeRateLimits, RULES, tooManyRequests } from '@/lib/auth/rate-limit';

const forgotPasswordSchema = z.object({
    email: z.string().email('Invalid email address'),
});

const GENERIC_MESSAGE = 'If that email is registered, a reset link has been sent.';

async function issueResetLink(email: string): Promise<void> {
    const user = await db.user.findUnique({ where: { email } });
    if (!user) return;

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

        // The account lookup and the email run after the response is sent, so a
        // registered and an unregistered email get the same response in the same time,
        // and a failed send (e.g. a Resend error) is only logged, never returned.
        after(async () => {
            try {
                await issueResetLink(email);
            } catch (error) {
                console.error('Forgot-password email failed:', error);
            }
        });

        return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
    } catch (error) {
        console.error('Forgot-password error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
