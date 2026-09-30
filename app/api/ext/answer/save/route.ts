import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/db';
import { withApiToken } from '@/lib/auth/api-token';
import { classifyQuestion, normalizeQuestion } from '@/lib/ext/question';

const Pair = z.object({
    question: z.string().trim().min(1).max(2000),
    answer: z.string().max(20000),
});
const Body = z.union([z.object({ answers: z.array(Pair).min(1).max(200) }), Pair]);

type Skipped = { question: string; reason: 'empty' | 'eeo' | 'consent' | 'accommodation' | 'duplicate' };

/**
 * Saves the values the user actually submitted into the answer bank, one upsert per
 * normalized question. EEO answers aren't stored here (they live on the profile) and
 * consent/accommodation answers aren't reusable, so both are skipped.
 */
export const POST = withApiToken(async (request, { userId }) => {
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid request', issues: parsed.error.issues }, { status: 400 });
    }
    const pairs = 'answers' in parsed.data ? parsed.data.answers : [parsed.data];

    const skipped: Skipped[] = [];
    const toSave = new Map<string, { questionText: string; answer: string }>();
    for (const { question, answer } of pairs) {
        const trimmed = answer.trim();
        const kind = classifyQuestion(question);
        const normalizedKey = normalizeQuestion(question);
        if (!trimmed || !normalizedKey) skipped.push({ question, reason: 'empty' });
        else if (kind.kind === 'eeo') skipped.push({ question, reason: 'eeo' });
        else if (kind.kind === 'manual') skipped.push({ question, reason: kind.reason });
        else {
            // Last one wins if the same question appears twice in one submission.
            const earlier = toSave.get(normalizedKey);
            if (earlier) skipped.push({ question: earlier.questionText, reason: 'duplicate' });
            toSave.set(normalizedKey, { questionText: question, answer: trimmed });
        }
    }

    await db.$transaction(
        [...toSave].map(([normalizedKey, { questionText, answer }]) => db.answerBank.upsert({
            where: { userId_normalizedKey: { userId, normalizedKey } },
            create: { userId, normalizedKey, questionText, answer },
            update: { questionText, answer },
        }))
    );

    return NextResponse.json({ saved: toSave.size, skipped });
});
