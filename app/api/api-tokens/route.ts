import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';
import { generateApiToken } from '@/lib/auth/api-token';

const MAX_NAME_LENGTH = 60;

const PUBLIC_FIELDS = { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true } as const;

export async function GET() {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const tokens = await db.apiToken.findMany({
        where: { userId: session.userId },
        select: PUBLIC_FIELDS,
        orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ tokens });
}

/** Generates a token. The raw value is in this response only -- it is never stored or shown again. */
export async function POST(request: NextRequest) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, MAX_NAME_LENGTH) : 'Browser extension';

    const { rawToken, tokenHash, prefix } = generateApiToken();
    const token = await db.apiToken.create({
        data: { userId: session.userId, name, tokenHash, prefix },
        select: PUBLIC_FIELDS,
    });

    return NextResponse.json({ token, rawToken }, { status: 201 });
}
