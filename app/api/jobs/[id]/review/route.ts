import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';

const reviewSchema = z.object({
    status: z.enum(['SHORTLIST', 'SKIP', 'APPLIED']),
});

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await requireAuth();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const body = await request.json();
    const validation = reviewSchema.safeParse(body);
    if (!validation.success) {
        return NextResponse.json({ error: validation.error.errors[0].message }, { status: 400 });
    }
    const { status } = validation.data;

    const job = await db.job.findUnique({ where: { id }, select: { id: true } });
    if (!job) {
        return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    const reviewedAt = new Date();
    await db.jobReview.upsert({
        where: { jobId: id },
        create: { jobId: id, status, reviewedAt },
        update: { status, reviewedAt },
    });

    return NextResponse.json({ success: true });
}
