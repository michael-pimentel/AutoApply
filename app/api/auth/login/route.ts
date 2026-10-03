import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { verifyPassword } from '@/lib/auth/password';
import { createSession } from '@/lib/auth/session';
import { clientIp, consumeRateLimits, RULES, tooManyRequests } from '@/lib/auth/rate-limit';
import { z } from 'zod';

const loginSchema = z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(1, 'Password is required'),
});

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();

        const validation = loginSchema.safeParse(body);
        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.errors[0].message },
                { status: 400 }
            );
        }

        const { email, password } = validation.data;

        const ip = clientIp(request.headers);
        const limit = await consumeRateLimits([
            { rule: RULES.loginPerIpAndEmail, id: `${ip}|${email}` },
            { rule: RULES.loginPerIp, id: ip },
        ]);
        if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

        const user = await db.user.findUnique({
            where: { email },
        });

        if (!user) {
            return NextResponse.json(
                { error: 'Invalid email or password' },
                { status: 401 }
            );
        }

        const isValidPassword = await verifyPassword(password, user.passwordHash);

        if (!isValidPassword) {
            return NextResponse.json(
                { error: 'Invalid email or password' },
                { status: 401 }
            );
        }

        await createSession(user.id, user.email);

        return NextResponse.json({
            success: true,
            user: {
                id: user.id,
                email: user.email,
            },
        });
    } catch (error) {
        console.error('Login error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
