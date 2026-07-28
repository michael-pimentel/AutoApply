import { describe, it, expect, afterEach, vi } from 'vitest';
import { greenhouseAdapter } from './greenhouse';
import { mockFetchOnce } from './test-helpers';
import fixture from './__fixtures__/greenhouse.json';

afterEach(() => vi.unstubAllGlobals());

describe('greenhouseAdapter', () => {
    it('normalizes every job in the fixture', async () => {
        mockFetchOnce(fixture);
        const jobs = await greenhouseAdapter.fetchJobs('stripe');
        expect(jobs).toHaveLength(fixture.jobs.length);
    });

    it('decodes HTML-entity-encoded content into real HTML, then derives plain text', async () => {
        mockFetchOnce(fixture);
        const jobs = await greenhouseAdapter.fetchJobs('stripe');
        const withContent = jobs.find(j => j.descriptionHtml);
        expect(withContent?.descriptionHtml).not.toMatch(/&lt;|&gt;/);
        expect(withContent?.descriptionHtml).toMatch(/<[a-z]/i);
        expect(withContent?.descriptionText).not.toMatch(/<[^>]*>/);
    });

    it('flags remote based on the free-text location name', async () => {
        mockFetchOnce(fixture);
        const jobs = await greenhouseAdapter.fetchJobs('stripe');
        const remoteJob = jobs.find(j => j.locationRaw && /remote/i.test(j.locationRaw));
        expect(remoteJob?.remote).toBe(true);
    });

    it('never guesses a salary -- always null', async () => {
        mockFetchOnce(fixture);
        const jobs = await greenhouseAdapter.fetchJobs('stripe');
        expect(jobs.every(j => j.salaryMin === null && j.salaryMax === null)).toBe(true);
    });

    it('uses absolute_url as the apply URL and embedded departments -- no second call made', async () => {
        const fetchSpy = vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 }));
        vi.stubGlobal('fetch', fetchSpy);
        const jobs = await greenhouseAdapter.fetchJobs('stripe');
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(jobs[0].applyUrl).toBe(fixture.jobs[0].absolute_url);
        expect(jobs[0].department).toBe(fixture.jobs[0].departments[0]?.name ?? null);
    });

    it('throws loudly when the response no longer matches the expected shape', async () => {
        mockFetchOnce({ jobs: [{ nope: 'this is not a job' }] });
        await expect(greenhouseAdapter.fetchJobs('stripe')).rejects.toThrow();
    });
});
