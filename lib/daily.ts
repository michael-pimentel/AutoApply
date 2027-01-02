/**
 * The daily job pull: SimplifyJobs listings (all US, new-grad + internship), Modesto-
 * area feeds, then every ATS board we poll. Each step is independent -- one failing
 * source never stops the others.
 */
import { db } from './db/db';
import { getOwnerUser } from './auth/owner';
import { DEFAULT_FILTER_PREFS } from './filter/defaults';
import { compileTitlePatterns } from './filter/stage1';
import { getResumeKeywordsForIngest, runIngest, type IngestSummary } from './ingest';
import { fetchExtraListings, fetchSimplifyListings, ingestListings, type FeedIngestSummary } from './sources/listing-feed';
import { ingestLocal } from './sources/local';
import { readPostings, type DetailsSummary } from './sources/details';
import { addBoards, boardsFromListings, retryBoards } from './sources/discover';
import { CA_BOARDS } from './sources/ca-boards';
import { searchEverywhere } from './sources/search';
import type { FeedListing } from './sources/listing-feed';

export interface DailyIngestResult {
    simplify?: FeedIngestSummary;
    extra?: FeedIngestSummary;
    local?: FeedIngestSummary;
    searches?: FeedIngestSummary[];
    ats?: IngestSummary;
    details?: DetailsSummary;
    errors: string[];
    durationMs: number;
}

export async function runDailyIngest(log: (msg: string) => void = console.log): Promise<DailyIngestResult> {
    const started = Date.now();
    const owner = await getOwnerUser();
    const prefs = (await db.userFilterPrefs.findUnique({ where: { userId: owner.id } })) ?? { ...DEFAULT_FILTER_PREFS, includeInternships: true };
    // Your own title words add to the built-in early-career software titles. On their own, a short
    // list like "Internship, new grad" would throw away "Software Engineer Intern" and "Junior Developer".
    const titleFilter = compileTitlePatterns({ ...prefs, titleIncludePatterns: [...new Set([...DEFAULT_FILTER_PREFS.titleIncludePatterns, ...prefs.titleIncludePatterns])] });
    const resumeKeywords = await getResumeKeywordsForIngest();
    const result: DailyIngestResult = { errors: [], durationMs: 0 };

    let allListings: FeedListing[] = [];
    try {
        log('Fetching SimplifyJobs new-grad + internship listings...');
        const listings = await fetchSimplifyListings({ includeInternships: prefs.includeInternships ?? true });
        allListings = listings;
        result.simplify = await ingestListings({
            source: 'simplify',
            listings,
            maxAgeDays: Math.max(prefs.maxAgeDays, 21),
            titleFilter,
            requireTitleMatch: false, // the feed is already early-career; only drop senior titles
            resumeKeywords,
        });
        log(`  simplify: ${result.simplify.kept} kept, ${result.simplify.jobsNew} new, ${result.simplify.jobsClosed} closed`);
    } catch (err) {
        result.errors.push(`simplify: ${err instanceof Error ? err.message : err}`);
    }

    try {
        log('Fetching the second new-grad + internship list...');
        const listings = await fetchExtraListings({ includeInternships: prefs.includeInternships ?? true });
        allListings = allListings.concat(listings);
        result.extra = await ingestListings({
            source: 'community',
            listings,
            maxAgeDays: Math.max(prefs.maxAgeDays, 21),
            titleFilter,
            requireTitleMatch: true, // not categorized like Simplify's, so hold it to your title filter
            resumeKeywords,
        });
        log(`  community: ${result.extra.kept} kept, ${result.extra.jobsNew} new, ${result.extra.jobsClosed} closed`);
    } catch (err) {
        result.errors.push(`community: ${err instanceof Error ? err.message : err}`);
    }

    try {
        const boards = await addBoards([...boardsFromListings(allListings), ...CA_BOARDS.map(([ats, token, name]) => ({ ats, token, name }))]);
        const back = await retryBoards();
        if (back) log(`  trying ${back} boards again that were switched off`);
        log(`Company boards: ${boards.found} linked from the lists, ${boards.added} new to poll`);
    } catch (err) {
        result.errors.push(`boards: ${err instanceof Error ? err.message : err}`);
    }

    try {
        log('Fetching Modesto-area government feeds...');
        result.local = await ingestLocal({ resumeKeywords });
        log(`  local: ${result.local.kept} kept, ${result.local.jobsNew} new`);
    } catch (err) {
        result.errors.push(`local: ${err instanceof Error ? err.message : err}`);
    }

    // Different sites, so these can run side by side. Reading postings comes after the searches that find them.
    await Promise.all([
        (async () => {
            log('Polling ATS boards (Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee)...');
            result.ats = await runIngest({ resumeKeywords, titleFilter });
            log(`  ats: ${result.ats.companiesPolled} companies, ${result.ats.jobsNew} new, ${result.ats.companiesFailed} failed`);
        })().catch(err => { result.errors.push(`ats: ${err instanceof Error ? err.message : err}`); }),
        (async () => {
            try {
                log('Searching Workday employers, Amazon, Workable, Himalayas, Y Combinator and Built In...');
                result.searches = [];
                for (const s of await searchEverywhere(log)) {
                    const r = await ingestListings({ source: s.source, listings: s.listings, maxAgeDays: 60, titleFilter, requireTitleMatch: true, resumeKeywords, listsEverything: false });
                    result.searches.push(r);
                    log(`  ${s.source}: ${r.kept} kept, ${r.jobsNew} new`);
                }
            } catch (err) {
                result.errors.push(`searches: ${err instanceof Error ? err.message : err}`);
            }
            log('Reading each listed posting for its requirements...');
            result.details = await readPostings({ log, resumeKeywords });
            log(`  postings: ${result.details.read} read, ${result.details.gone} no longer open, ${result.details.checked} checked`);
        })().catch(err => { result.errors.push(`postings: ${err instanceof Error ? err.message : err}`); }),
    ]);

    result.durationMs = Date.now() - started;
    for (const e of result.errors) log(`  ERROR ${e}`);
    return result;
}
