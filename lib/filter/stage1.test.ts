import { describe, it, expect } from 'vitest';
import { runStage1Filter } from './stage1';
import { DEFAULT_FILTER_PREFS } from './defaults';
import type { FilterableJob } from './types';

const NOW = new Date('2026-07-29T00:00:00Z');

function job(overrides: Partial<FilterableJob> & { id: string; title: string }): FilterableJob {
    return {
        location: 'Remote',
        remote: true,
        firstSeenAt: NOW,
        postedAt: null,
        companyName: 'Acme',
        reviewStatus: null,
        salaryMin: null,
        salaryMax: null,
        ...overrides,
    };
}

const NO_BLACKLIST = new Set<string>();

describe('runStage1Filter', () => {
    it('keeps a job matching an include pattern and no exclude pattern', () => {
        const jobs = [job({ id: '1', title: 'Software Engineer, New Grad' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors.map(j => j.id)).toEqual(['1']);
    });

    it('drops a job matching no include pattern', () => {
        const jobs = [job({ id: '1', title: 'Product Marketing Manager' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors).toHaveLength(0);
        expect(result.funnel.afterTitleInclude).toBe(0);
    });

    it('drops a job matching an include pattern but also a seniority exclude pattern', () => {
        const jobs = [job({ id: '1', title: 'Senior Software Engineer' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors).toHaveLength(0);
        expect(result.funnel.afterTitleInclude).toBe(1); // matched include...
        expect(result.funnel.afterTitleExclude).toBe(0); // ...but excluded right after
    });

    it('excludes on the "N+ years" experience patterns', () => {
        const jobs = [job({ id: '1', title: 'Software Engineer (10+ years experience)' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors).toHaveLength(0);
    });

    it('does not treat "vp" or "ca" as substrings of unrelated words', () => {
        // Regression guard for the word-boundary fix on the two short abbreviation patterns.
        const jobs = [
            job({ id: '1', title: 'Software Engineer - Developer Platform', location: 'Chicago, IL', remote: false }),
        ];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        // "Developer" contains no "vp"; "Chicago" contains the substring "ca" but not
        // as a whole word -- this job should fail on LOCATION (Chicago isn't allowed),
        // not survive by accident because "ca" false-matched inside "Chicago".
        expect(result.survivors).toHaveLength(0);
        expect(result.funnel.afterTitleExclude).toBe(1); // title itself is fine
        expect(result.funnel.afterLocation).toBe(0); // Chicago correctly rejected
    });

    it('passes remote jobs regardless of location text', () => {
        const jobs = [job({ id: '1', title: 'Backend Engineer', remote: true, location: 'Anywhere' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors.map(j => j.id)).toEqual(['1']);
    });

    it('passes a non-remote California job by location text', () => {
        const jobs = [job({ id: '1', title: 'Backend Engineer', remote: false, location: 'San Francisco, CA' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors.map(j => j.id)).toEqual(['1']);
    });

    it('drops a non-remote job outside California', () => {
        const jobs = [job({ id: '1', title: 'Backend Engineer', remote: false, location: 'Austin, TX' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors).toHaveLength(0);
    });

    it('drops a job with no location text that also is not remote', () => {
        const jobs = [job({ id: '1', title: 'Backend Engineer', remote: false, location: null })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors).toHaveLength(0);
    });

    it('remoteOnly=true rejects an in-office California job even though locationAllow would match it', () => {
        const prefs = { ...DEFAULT_FILTER_PREFS, remoteOnly: true };
        const jobs = [job({ id: '1', title: 'Backend Engineer', remote: false, location: 'San Francisco, CA' })];
        const result = runStage1Filter(jobs, prefs, NO_BLACKLIST, NOW);
        expect(result.survivors).toHaveLength(0);
    });

    it('respects maxAgeDays (default is 14 days)', () => {
        const old = new Date(NOW.getTime() - 16 * 24 * 60 * 60 * 1000);
        const recent = new Date(NOW.getTime() - 10 * 24 * 60 * 60 * 1000);
        const jobs = [
            job({ id: 'old', title: 'Software Engineer', firstSeenAt: old }),
            job({ id: 'recent', title: 'Software Engineer', firstSeenAt: recent }),
        ];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors.map(j => j.id)).toEqual(['recent']);
        expect(result.funnel.afterAge).toBe(1);
    });

    describe('age filter uses an effective date (postedAt, falling back to firstSeenAt)', () => {
        it('rejects a job whose real postedAt is old, even though firstSeenAt is recent', () => {
            // The exact bug this guards against: first ingest run sets firstSeenAt=today
            // for a job that was actually posted years ago and just still happens to be open.
            const oldPostedAt = new Date('2017-01-01');
            const jobs = [job({
                id: '1', title: 'Software Engineer', firstSeenAt: NOW, postedAt: oldPostedAt,
            })];
            const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
            expect(result.survivors).toHaveLength(0);
        });

        it('keeps a job whose real postedAt is recent, even though firstSeenAt is old', () => {
            const oldFirstSeen = new Date(NOW.getTime() - 40 * 24 * 60 * 60 * 1000);
            const recentPostedAt = new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000);
            const jobs = [job({
                id: '1', title: 'Software Engineer', firstSeenAt: oldFirstSeen, postedAt: recentPostedAt,
            })];
            const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
            expect(result.survivors.map(j => j.id)).toEqual(['1']);
        });

        it('falls back to firstSeenAt when postedAt is null (not every ATS provider reports it)', () => {
            const recent = new Date(NOW.getTime() - 5 * 24 * 60 * 60 * 1000);
            const old = new Date(NOW.getTime() - 20 * 24 * 60 * 60 * 1000);
            const jobs = [
                job({ id: 'recent-no-posted', title: 'Software Engineer', firstSeenAt: recent, postedAt: null }),
                job({ id: 'old-no-posted', title: 'Software Engineer', firstSeenAt: old, postedAt: null }),
            ];
            const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
            expect(result.survivors.map(j => j.id)).toEqual(['recent-no-posted']);
        });
    });

    it('excludes a blacklisted company', () => {
        const jobs = [job({ id: '1', title: 'Software Engineer', companyName: 'BadCo' })];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, new Set(['badco']), NOW);
        expect(result.survivors).toHaveLength(0);
    });

    it('excludes jobs already marked SKIP or APPLIED, but keeps NEW/SHORTLIST', () => {
        const jobs = [
            job({ id: 'skip', title: 'Software Engineer', reviewStatus: 'SKIP' }),
            job({ id: 'applied', title: 'Software Engineer', reviewStatus: 'APPLIED' }),
            job({ id: 'new', title: 'Software Engineer', reviewStatus: 'NEW' }),
            job({ id: 'shortlist', title: 'Software Engineer', reviewStatus: 'SHORTLIST' }),
        ];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        expect(result.survivors.map(j => j.id).sort()).toEqual(['new', 'shortlist']);
    });

    describe('salary rule (CRITICAL: null must pass every check)', () => {
        const prefsWithMin = { ...DEFAULT_FILTER_PREFS, minSalary: 100_000 };

        it('passes a job with no salary data at all, even with minSalary set', () => {
            const jobs = [job({ id: '1', title: 'Software Engineer', salaryMin: null, salaryMax: null })];
            const result = runStage1Filter(jobs, prefsWithMin, NO_BLACKLIST, NOW);
            expect(result.survivors.map(j => j.id)).toEqual(['1']);
        });

        it('rejects a job with a real salary below the minimum', () => {
            const jobs = [job({ id: '1', title: 'Software Engineer', salaryMin: 60_000, salaryMax: 80_000 })];
            const result = runStage1Filter(jobs, prefsWithMin, NO_BLACKLIST, NOW);
            expect(result.survivors).toHaveLength(0);
        });

        it('passes a job with a real salary at/above the minimum', () => {
            const jobs = [job({ id: '1', title: 'Software Engineer', salaryMin: 110_000, salaryMax: 140_000 })];
            const result = runStage1Filter(jobs, prefsWithMin, NO_BLACKLIST, NOW);
            expect(result.survivors.map(j => j.id)).toEqual(['1']);
        });

        it('does not filter on salary at all when minSalary is null (the seeded default)', () => {
            const jobs = [job({ id: '1', title: 'Software Engineer', salaryMin: 1, salaryMax: 1 })];
            const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
            expect(result.survivors.map(j => j.id)).toEqual(['1']);
        });
    });

    it('produces a funnel that only shrinks or holds steady at each step', () => {
        const jobs = [
            job({ id: '1', title: 'Software Engineer, New Grad' }),
            job({ id: '2', title: 'Senior Software Engineer' }),
            job({ id: '3', title: 'Product Manager' }),
            job({ id: '4', title: 'Backend Engineer', remote: false, location: 'Austin, TX' }),
            job({ id: '5', title: 'ML Engineer', firstSeenAt: new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000) }),
        ];
        const result = runStage1Filter(jobs, DEFAULT_FILTER_PREFS, NO_BLACKLIST, NOW);
        const f = result.funnel;
        expect(f.total).toBe(5);
        expect(f.afterTitleInclude).toBeLessThanOrEqual(f.total);
        expect(f.afterTitleExclude).toBeLessThanOrEqual(f.afterTitleInclude);
        expect(f.afterLocation).toBeLessThanOrEqual(f.afterTitleExclude);
        expect(f.afterAge).toBeLessThanOrEqual(f.afterLocation);
        expect(f.final).toBeLessThanOrEqual(f.afterAge);
        expect(f.final).toBe(1); // only job 1 survives all five real-world knockouts
    });
});
