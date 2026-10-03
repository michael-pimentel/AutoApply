import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';
import { textOfResume } from '@/lib/scoring/get-resume-text';
import { analyzeResumeGeneral } from '@/lib/llm/resume-analyzer';

export async function POST(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await requireAuth();
        const { id } = await params;

        const resume = await db.resume.findUnique({
            where: { id },
            select: { id: true, userId: true, filename: true, textContent: true },
        });

        if (!resume || resume.userId !== session.userId) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }

        const resumeText = await textOfResume(resume);

        if (!resumeText || resumeText.length < 50) {
            return NextResponse.json({ error: 'Could not extract text from resume — is it a scanned image?' }, { status: 400 });
        }

        const analysis = await analyzeResumeGeneral(resumeText);
        return NextResponse.json(analysis);
    } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.error('Resume analyze error:', msg);
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
