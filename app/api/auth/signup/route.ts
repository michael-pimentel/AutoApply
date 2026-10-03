import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { hashPassword, validateEmail, validatePassword } from '@/lib/auth/password';
import { createSession } from '@/lib/auth/session';
import { isSignupEnabled } from '@/lib/auth/owner';
import { z } from 'zod';

const signupSchema = z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
});

export async function POST(request: NextRequest) {
    // Single-user instance: the owner account is created once (with SIGNUP_ENABLED=true),
    // then sign-up stays off so nobody else can get a session.
    if (!isSignupEnabled()) {
        return NextResponse.json({ error: 'Sign-up is disabled on this instance.' }, { status: 403 });
    }

    try {
        const body = await request.json();

        // Validate input
        const validation = signupSchema.safeParse(body);
        if (!validation.success) {
            return NextResponse.json(
                { error: validation.error.errors[0].message },
                { status: 400 }
            );
        }

        const { email, password } = validation.data;

        // Additional password validation
        const passwordValidation = validatePassword(password);
        if (!passwordValidation.valid) {
            return NextResponse.json(
                { error: passwordValidation.errors[0] },
                { status: 400 }
            );
        }

        // Check if user already exists
        const existingUser = await db.user.findUnique({
            where: { email },
        });

        if (existingUser) {
            return NextResponse.json(
                { error: 'Email already registered' },
                { status: 400 }
            );
        }

        // Hash password and create user
        const passwordHash = await hashPassword(password);
        const user = await db.user.create({
            data: {
                email,
                passwordHash,
            },
        });

        // Create session
        await createSession(user.id, user.email);

        return NextResponse.json(
            {
                success: true,
                user: {
                    id: user.id,
                    email: user.email,
                },
            },
            { status: 201 }
        );
    } catch (error) {
        console.error('Signup error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
