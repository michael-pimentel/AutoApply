import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/session';
import { getResumeText } from '@/lib/scoring/get-resume-text';
import { scoreSingleJob } from '@/lib/scoring/score-single-job';
import { getLLMProvider } from '@/lib/llm/providers';

export async function POST(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    let session;
    try {
        session = await requireAuth();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    try {
        const resumeText = await getResumeText(session.userId);
        const provider = getLLMProvider();

        const result = await scoreSingleJob(id, resumeText, { provider });

        if (!result.found) {
            return NextResponse.json({ error: 'Job not found' }, { status: 404 });
        }
        if (result.score == null) {
            return NextResponse.json({ error: 'Scoring failed -- the LLM response could not be parsed. Try again.' }, { status: 502 });
        }

        return NextResponse.json({ score: result.score, reason: result.reason, cached: result.cached });
    } catch (error) {
        const msg = error instanceof Error ? error.message : 'Internal server error';
        console.error('On-click scoring error:', error);
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}
