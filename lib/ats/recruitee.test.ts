import { describe, it, expect, afterEach, vi } from 'vitest';
import { recruiteeAdapter } from './recruitee';
import { mockFetchOnce } from './test-helpers';
import fixture from './__fixtures__/recruitee.json';

afterEach(() => vi.unstubAllGlobals());

describe('recruiteeAdapter', () => {
    it('normalizes every published offer in the fixture', async () => {
        mockFetchOnce(fixture);
        const jobs = await recruiteeAdapter.fetchJobs('greatminds');
        expect(jobs).toHaveLength(fixture.offers.filter(o => o.status === 'published').length);
    });

    it('filters out non-published offers', async () => {
        mockFetchOnce({ offers: [...fixture.offers, { ...fixture.offers[0], id: 999999, status: 'draft' }] });
        const jobs = await recruiteeAdapter.fetchJobs('greatminds');
        expect(jobs.find(j => j.externalId === '999999')).toBeUndefined();
    });

    it('prefers careers_apply_url over careers_url', async () => {
        mockFetchOnce(fixture);
        const jobs = await recruiteeAdapter.fetchJobs('greatminds');
        const offer = fixture.offers[0];
        const job = jobs.find(j => j.externalId === String(offer.id));
        expect(job?.applyUrl).toBe(offer.careers_apply_url ?? offer.careers_url);
    });

    it('parses the space-delimited "YYYY-MM-DD HH:MM:SS UTC" published_at format', async () => {
        mockFetchOnce(fixture);
        const jobs = await recruiteeAdapter.fetchJobs('greatminds');
        const withDate = fixture.offers.find(o => o.published_at);
        const job = jobs.find(j => j.externalId === String(withDate?.id));
        expect(job?.postedAt).toBeInstanceOf(Date);
        expect(job?.postedAt?.toISOString()).not.toBe('Invalid Date');
    });

    it('only trusts the structured salary field, never the free-text description', async () => {
        mockFetchOnce({
            offers: [{
                ...fixture.offers[0],
                salary: { min: null, max: null, currency: null },
                requirements: 'The salary range is $45,000-$48,000 annually.',
            }],
        });
        const jobs = await recruiteeAdapter.fetchJobs('greatminds');
        expect(jobs[0].salaryMin).toBeNull();
        expect(jobs[0].salaryMax).toBeNull();
    });

    it('uses the structured salary field when it is actually populated', async () => {
        mockFetchOnce({ offers: [{ ...fixture.offers[0], salary: { min: 90000, max: 110000, currency: 'USD' } }] });
        const jobs = await recruiteeAdapter.fetchJobs('greatminds');
        expect(jobs[0]).toMatchObject({ salaryMin: 90000, salaryMax: 110000, salaryCurrency: 'USD' });
    });

    it('reads remote strictly from the `remote` boolean', async () => {
        mockFetchOnce(fixture);
        const jobs = await recruiteeAdapter.fetchJobs('greatminds');
        fixture.offers.filter(o => o.status === 'published').forEach(offer => {
            const job = jobs.find(j => j.externalId === String(offer.id));
            expect(job?.remote).toBe(offer.remote === true);
        });
    });

    it('throws loudly when the response no longer matches the expected shape', async () => {
        mockFetchOnce({ jobs: [] });
        await expect(recruiteeAdapter.fetchJobs('greatminds')).rejects.toThrow();
    });
});
