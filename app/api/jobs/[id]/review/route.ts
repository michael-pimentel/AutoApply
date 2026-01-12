import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { getLLMClient } from '@/lib/llm/llm-client';
import PROMPTS from '@/lib/llm/prompts';
import { ResumeTailor } from '@/lib/llm/resume-tailor'; // Will implement next

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> } // Params are promises in Next.js 15
) {
    try {
        const session = await requireAuth();
        const { id: jobId } = await params;
        const body = await request.json();
        const { decision } = body;

        if (!['YES', 'NO'].includes(decision)) {
            return NextResponse.json({ error: 'Invalid decision' }, { status: 400 });
        }

        // Save review
        const review = await db.jobReview.create({
            data: {
                userId: session.userId,
                jobId,
                decision,
            },
        });

        // If YES, trigger resume tailoring
        if (decision === 'YES') {
            // We process this asynchronously to not block the UI
            // In a production app, use a true queue (Bull/Redis)
            // Here we just fire and forget (or await if fast enough)

            // Check if user has a base resume
            const baseResume = await db.resume.findFirst({
                where: { userId: session.userId, isBase: true },
            });

            if (baseResume) {
                // Trigger tailoring in background
                const tailor = new ResumeTailor();
                tailor.tailorResume(session.userId, jobId, baseResume.id).catch(console.error);

                // Also create an application in DRAFT state
                await db.application.create({
                    data: {
                        userId: session.userId,
                        jobId,
                        status: 'DRAFT',
                    },
                });
            }
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Review error:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
