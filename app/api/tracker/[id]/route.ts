import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';
import { normalizeQuestion } from '@/lib/ext/question';
import { startApplier } from '@/lib/apply/launcher';
import { openJobs } from '@/lib/queue/today';
import { canAutoApply } from '@/lib/ats/apply-ats';

type Action =
    | { action: 'mark_applied' }
    | { action: 'open' }
    | { action: 'drop' }
    | { action: 'answer'; answers: Array<{ key?: string; question: string; answer: string }> };

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { id } = await params;
    const app = await db.application.findUnique({ where: { id }, include: { job: { select: { applyAts: true } } } });
    if (!app || app.userId !== session.userId) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const body = (await request.json().catch(() => ({}))) as Action;
    switch (body.action) {
        case 'mark_applied':
            await db.application.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: new Date(), errorMessage: null } });
            break;
        case 'drop':
            await db.application.delete({ where: { id } });
            if (app.jobId) {
                await db.jobReview.upsert({
                    where: { jobId: app.jobId },
                    create: { jobId: app.jobId, status: 'SKIP', reviewedAt: new Date() },
                    update: { status: 'SKIP', reviewedAt: new Date() },
                });
            }
            break;
        case 'answer': {
            const answers = Array.isArray(body.answers) ? body.answers : [];
            for (const a of answers) {
                if (typeof a?.question !== 'string' || typeof a?.answer !== 'string' || !a.answer.trim()) continue;
                // std:* keys are the one-time standard answers (lib/apply/answers.ts).
                // std:* = one-time standard answers; "question@@company" = a correction for one company's form.
                const normalizedKey = typeof a.key === 'string' && (a.key.startsWith('std:') || a.key.includes('@@')) ? a.key : normalizeQuestion(a.question);
                await db.answerBank.upsert({
                    where: { userId_normalizedKey: { userId: session.userId, normalizedKey } },
                    create: { userId: session.userId, questionText: a.question, normalizedKey, answer: a.answer.trim() },
                    update: { questionText: a.question, answer: a.answer.trim() },
                });
            }
            // Saved for every later form. This one may already be open, so leave its tab alone.
            await db.application.update({ where: { id }, data: { needsInput: null } });
            break;
        }
        case 'open':
            if (!app.jobId || !canAutoApply(app.job?.applyAts)) {
                return NextResponse.json({ error: 'AutoApply can’t fill in this site. Open the posting instead.' }, { status: 400 });
            }
            await openJobs(session.userId, [app.jobId]);
            startApplier();
            break;
        default:
            return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
}
