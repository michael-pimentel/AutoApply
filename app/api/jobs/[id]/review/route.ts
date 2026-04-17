import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { ResumeTailor } from '@/lib/llm/resume-tailor';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    let session;
    try {
        session = await requireAuth();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id: jobId } = await params;
        const body = await request.json();
        const { decision } = body;

        if (!['YES', 'NO'].includes(decision)) {
            return NextResponse.json({ error: 'Invalid decision' }, { status: 400 });
        }

        const job = await db.job.findUnique({ where: { id: jobId } });
        if (!job) {
            return NextResponse.json({ error: 'Job not found' }, { status: 404 });
        }

        // Save review (upsert handles re-reviews gracefully)
        await db.jobReview.upsert({
            where: { userId_jobId: { userId: session.userId, jobId } },
            create: { userId: session.userId, jobId, decision },
            update: { decision },
        });

        if (decision === 'YES') {
            const baseResume = await db.resume.findFirst({
                where: { userId: session.userId, isBase: true },
            });

            // Always create an application so it appears in the Applications page
            const existingApp = await db.application.findUnique({
                where: { userId_jobId: { userId: session.userId, jobId } },
            });

            if (!existingApp) {
                await db.application.create({
                    data: {
                        userId: session.userId,
                        jobId,
                        // DRAFT if resume exists (tailoring will run)
                        // PENDING_APPROVAL if no resume (user applies manually)
                        status: baseResume ? 'DRAFT' : 'PENDING_APPROVAL',
                    },
                });
            }

            if (baseResume) {
                const tailor = new ResumeTailor();
                tailor.tailorResume(session.userId, jobId, baseResume.id).catch(console.error);
            }

            return NextResponse.json({
                success: true,
                applyUrl: job.applyUrl,
                hasResume: !!baseResume,
            });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Review error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
