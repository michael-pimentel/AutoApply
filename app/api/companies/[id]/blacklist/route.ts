import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/db';
import { requireAuth } from '@/lib/auth/session';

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

    const company = await db.company.findUnique({ where: { id }, select: { name: true } });
    if (!company) {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
    }

    await db.companyBlacklist.upsert({
        where: { userId_companyName: { userId: session.userId, companyName: company.name } },
        create: { userId: session.userId, companyName: company.name },
        update: {},
    });

    return NextResponse.json({ success: true, companyName: company.name });
}
