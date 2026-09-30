import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';
import { DEFAULT_FILTER_PREFS } from '@/lib/filter/defaults';
import { keywordsToPatterns, patternsToKeywords } from '@/lib/filter/keywords';

// Lets the user directly control which job titles get stored at all (see lib/ingest.ts's
// title filter). Keywords are plain text, except that a stored regex pattern sent back
// unchanged stays a regex -- see lib/filter/keywords.ts for why that round trip matters.
export async function PATCH(request: NextRequest) {
    const session = await getSession();
    if (!session) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const keywords = Array.isArray(body.keywords) ? body.keywords : null;
    if (!keywords || !keywords.every((k: unknown) => typeof k === 'string')) {
        return NextResponse.json({ error: 'keywords must be a string array' }, { status: 400 });
    }

    const existing = await db.userFilterPrefs.findUnique({
        where: { userId: session.userId },
        select: { titleIncludePatterns: true },
    });
    const currentPatterns = existing?.titleIncludePatterns ?? DEFAULT_FILTER_PREFS.titleIncludePatterns;
    const titleIncludePatterns = keywordsToPatterns(keywords, currentPatterns);

    if (titleIncludePatterns.length === 0) {
        return NextResponse.json({ error: 'At least one keyword is required' }, { status: 400 });
    }

    // upsert, not update: a user who has never loaded triage has no prefs row yet.
    await db.userFilterPrefs.upsert({
        where: { userId: session.userId },
        create: { userId: session.userId, ...DEFAULT_FILTER_PREFS, titleIncludePatterns },
        update: { titleIncludePatterns },
    });

    return NextResponse.json({ titleIncludePatterns, keywords: patternsToKeywords(titleIncludePatterns) });
}
