import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/db';
import { withApiToken } from '@/lib/auth/api-token';
import { answerQuestion } from '@/lib/ext/answer';
import { resolveJob } from '@/lib/ext/resolve-job';
import { getResumeText } from '@/lib/scoring/get-resume-text';
import { getLLMProvider } from '@/lib/llm/providers';

const Body = z.object({
    question: z.string().trim().min(1).max(2000),
    jobId: z.string().max(64).optional(),
    jobUrl: z.string().url().max(2000).optional(),
    fieldType: z.enum(['text', 'textarea', 'select', 'radio', 'checkbox']).optional(),
    options: z.array(z.string().max(500)).max(100).optional(),
    maxLength: z.number().int().positive().max(20000).optional(),
});

/**
 * One form question -> an answer for the extension to fill (and highlight for review).
 * Source order: stored EEO value > skip (consent/accommodation) > answer bank > LLM draft.
 */
export const POST = withApiToken(async (request, { userId }) => {
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid request', issues: parsed.error.issues }, { status: 400 });
    }
    const { question, jobId, jobUrl, fieldType, options, maxLength } = parsed.data;

    try {
        const job = await resolveJob({ jobId, jobUrl });
        const result = await answerQuestion({ question, fieldType, options, maxLength }, {
            job,
            findBankAnswer: normalizedKey => db.answerBank.findUnique({
                where: { userId_normalizedKey: { userId, normalizedKey } },
                select: { answer: true, updatedAt: true },
            }),
            loadProfile: () => db.userProfile.findUnique({ where: { userId } }),
            loadResumeText: () => getResumeText(userId),
            provider: getLLMProvider,
        });
        return NextResponse.json({ ...result, job: job ? { id: job.id, title: job.title, company: job.companyName } : null });
    } catch (error) {
        console.error('ext/answer error:', error);
        const message = error instanceof Error ? error.message : 'Could not draft an answer';
        return NextResponse.json({ error: message }, { status: 502 });
    }
});
