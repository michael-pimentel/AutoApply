import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { db } from '@/lib/db/db';
import { DEFAULT_FILTER_PREFS } from '@/lib/filter/defaults';
import { compileTitlePatterns } from '@/lib/filter/stage1';
import { extractResumeKeywords } from '@/lib/filter/heuristic';
import { jobFromPage, jobsOnPage, type PageJobs } from '@/lib/sources/capture';
import { ingestListings } from '@/lib/sources/listing-feed';

/**
 * Adds jobs from a page you have open in the built-in browser. `one` adds the single job the
 * page is about (any site) and returns its id, so its form can be filled in.
 */
export async function POST(request: NextRequest) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = (await request.json().catch(() => null)) as { page?: PageJobs; one?: boolean } | null;
    const page = body?.page;
    if (!page || typeof page.url !== 'string' || typeof page.title !== 'string') return NextResponse.json({ error: 'Nothing to read on this page' }, { status: 400 });

    const resume = await db.resume.findFirst({ where: { userId: session.userId, isBase: true }, select: { textContent: true } });
    const common = { maxAgeDays: 3650, resumeKeywords: extractResumeKeywords(resume?.textContent ?? ''), keepOld: true };

    if (body.one) {
        const listing = jobFromPage(page);
        if (!listing) return NextResponse.json({ error: 'This page has no address' }, { status: 400 });
        const known = await db.job.findFirst({ where: { applyUrl: { startsWith: listing.url.replace(/\/(apply|application)\/?$/, '') }, closedAt: null }, select: { id: true, title: true, company: { select: { name: true } } } });
        if (known) return NextResponse.json({ id: known.id, title: known.title, company: known.company.name, known: true });
        await ingestListings({ ...common, source: 'web', listings: [listing], usOnly: false });
        const job = await db.job.findFirst({ where: { externalId: `web:${listing.id}` }, select: { id: true } });
        return NextResponse.json({ id: job?.id, title: listing.title, company: listing.company });
    }

    const found = jobsOnPage(page);
    if (!found) return NextResponse.json({ error: 'AutoApply reads job lists on LinkedIn, Indeed, ZipRecruiter, Wellfound, Handshake, Glassdoor and Dice. To add a single job, right-click its page.' }, { status: 400 });
    const r = await ingestListings({ ...common, source: found.source, listings: found.listings, titleFilter: compileTitlePatterns(DEFAULT_FILTER_PREFS) });
    return NextResponse.json({ found: found.listings.length, added: r.jobsNew, known: r.jobsUpdated, skipped: found.listings.length - r.kept });
}
