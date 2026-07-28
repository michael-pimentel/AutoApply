import { describe, it, expect, afterEach, vi } from 'vitest';
import { leverAdapter } from './lever';
import { mockFetchOnce } from './test-helpers';
import fixture from './__fixtures__/lever.json';

afterEach(() => vi.unstubAllGlobals());

describe('leverAdapter', () => {
    it('normalizes every job in the fixture, pulling title from `text`', async () => {
        mockFetchOnce(fixture);
        const jobs = await leverAdapter.fetchJobs('palantir');
        expect(jobs).toHaveLength(fixture.length);
        expect(jobs[0].title).toBe(fixture[0].text);
    });

    it('treats an empty array as a valid, non-error response', async () => {
        mockFetchOnce([]);
        const jobs = await leverAdapter.fetchJobs('some-unknown-or-quiet-company');
        expect(jobs).toEqual([]);
    });

    it('derives remote strictly from workplaceType === "remote"', async () => {
        mockFetchOnce(fixture);
        const jobs = await leverAdapter.fetchJobs('palantir');
        jobs.forEach((job, i) => {
            expect(job.remote).toBe((fixture[i].workplaceType ?? '').toLowerCase() === 'remote');
        });
    });

    it('composes descriptionHtml/descriptionText from opening + description + lists + additional', async () => {
        mockFetchOnce(fixture);
        const jobs = await leverAdapter.fetchJobs('palantir');
        const withLists = jobs.find((_, i) => (fixture[i].lists?.length ?? 0) > 0);
        expect(withLists?.descriptionHtml).toContain('<h3>');
        expect(withLists?.descriptionText).not.toMatch(/<[^>]*>/);
    });

    it('never guesses a salary -- always null', async () => {
        mockFetchOnce(fixture);
        const jobs = await leverAdapter.fetchJobs('palantir');
        expect(jobs.every(j => j.salaryMin === null && j.salaryMax === null)).toBe(true);
    });

    it('throws loudly when the response is not the expected bare array', async () => {
        mockFetchOnce({ postings: [] });
        await expect(leverAdapter.fetchJobs('palantir')).rejects.toThrow();
    });
});
