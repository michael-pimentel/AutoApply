import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { textOfResume } from '@/lib/scoring/get-resume-text';
import { analyzeResumeForJob } from '@/lib/llm/resume-analyzer';

export async function POST(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await requireAuth();
        const { id } = await params;

        const application = await db.application.findUnique({
            where: { id },
            include: { job: { include: { company: true } } },
        });

        if (!application || application.userId !== session.userId) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }

        if (!application.job) {
            return NextResponse.json({ error: 'This application has no associated job to analyze' }, { status: 400 });
        }

        const resume = await db.resume.findFirst({
            where: { userId: session.userId, isBase: true },
            select: { id: true, filename: true, textContent: true },
        });

        if (!resume) {
            return NextResponse.json({ error: 'No base resume found' }, { status: 400 });
        }

        const resumeText = await textOfResume(resume);

        if (!resumeText || resumeText.length < 50) {
            return NextResponse.json({ error: 'Could not extract text from resume' }, { status: 400 });
        }

        const analysis = await analyzeResumeForJob(
            resumeText,
            application.job.title,
            application.job.company.name,
            application.job.descriptionText ?? application.job.descriptionHtml ?? ''
        );

        return NextResponse.json(analysis);
    } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.error('Analysis error:', msg);
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
