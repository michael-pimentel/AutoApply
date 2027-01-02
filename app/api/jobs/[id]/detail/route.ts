import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';
import { compareSkills } from '@/lib/filter/heuristic';
import { safeHtml } from '@/lib/html/safe-html';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { id } = await params;
    const job = await db.job.findUnique({
        where: { id },
        select: { descriptionHtml: true, descriptionText: true, salaryMin: true, salaryMax: true, salaryCurrency: true, department: true, degrees: true },
    });
    if (!job) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const resume = await db.resume.findFirst({ where: { userId: session.userId, isBase: true }, select: { textContent: true } });
    const skills = job.descriptionText && resume?.textContent ? compareSkills(resume.textContent, job.descriptionText) : {};
    const { descriptionHtml, descriptionText, ...rest } = job;
    return NextResponse.json({ ...rest, ...skills, html: descriptionHtml || descriptionText ? safeHtml(descriptionHtml ?? descriptionText!) : null });
}
