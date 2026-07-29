import { Resend } from 'resend';

const FROM_ADDRESS = 'AutoApply <onboarding@resend.dev>';

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
    if (!process.env.RESEND_API_KEY) {
        throw new Error('RESEND_API_KEY is not set in .env');
    }

    const resend = new Resend(process.env.RESEND_API_KEY);

    const { error } = await resend.emails.send({
        from: FROM_ADDRESS,
        to,
        subject: 'Reset your AutoApply password',
        html: `
            <p>Someone requested a password reset for this AutoApply account.</p>
            <p><a href="${resetUrl}">Click here to set a new password</a>. This link expires in 1 hour.</p>
            <p>If you didn't request this, you can ignore this email.</p>
        `,
    });

    if (error) {
        throw new Error(`Resend API error: ${error.message}`);
    }
}
