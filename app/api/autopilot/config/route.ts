import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { revalidatePath } from 'next/cache';

export async function POST(request: NextRequest) {
    try {
        const session = await requireAuth();
        const formData = await request.formData();

        // Checkbox is "on" if checked, missing if unchecked
        const enabled = formData.get('enabled') === 'on';
        const limit = parseInt(formData.get('limit') as string || '10');
        const threshold = parseInt(formData.get('threshold') as string || '70');

        await db.user.update({
            where: { id: session.userId },
            data: {
                autopilotEnabled: enabled,
                dailySubmissionLimit: limit,
                fitScoreThreshold: threshold,
            },
        });

        // Revalidate the page so it shows updated values
        revalidatePath('/autopilot');

        // Redirect back to page
        return NextResponse.redirect(new URL('/autopilot', request.url));
    } catch (error) {
        console.error('Failed to update config:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
