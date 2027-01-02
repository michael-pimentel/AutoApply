import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';
import { ARTIFACT_DIR } from '@/lib/apply/launcher';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { id } = await params;
    const app = await db.application.findUnique({ where: { id }, select: { userId: true, screenshotPath: true } });
    if (!app || app.userId !== session.userId || !app.screenshotPath) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const file = path.resolve(ARTIFACT_DIR, path.basename(app.screenshotPath));
    const data = await readFile(file).catch(() => null);
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return new NextResponse(new Uint8Array(data), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=3600' } });
}
