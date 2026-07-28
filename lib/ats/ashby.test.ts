import { describe, it, expect, afterEach, vi } from 'vitest';
import { ashbyAdapter } from './ashby';
import { mockFetchOnce } from './test-helpers';
import fixture from './__fixtures__/ashby.json';

afterEach(() => vi.unstubAllGlobals());

describe('ashbyAdapter', () => {
    it('normalizes every listed job in the fixture', async () => {
        mockFetchOnce(fixture);
        const jobs = await ashbyAdapter.fetchJobs('ramp');
        const expectedCount = fixture.jobs.filter(j => j.isListed).length;
        expect(jobs).toHaveLength(expectedCount);
    });

    it('filters out jobs where isListed is false', async () => {
        mockFetchOnce({ jobs: [...fixture.jobs, { ...fixture.jobs[0], id: 'unlisted-job', isListed: false }], apiVersion: fixture.apiVersion });
        const jobs = await ashbyAdapter.fetchJobs('ramp');
        expect(jobs.find(j => j.externalId === 'unlisted-job')).toBeUndefined();
    });

    it('trims stray whitespace from titles', async () => {
        mockFetchOnce({ jobs: [{ ...fixture.jobs[0], title: '  Padded Title  ' }], apiVersion: fixture.apiVersion });
        const jobs = await ashbyAdapter.fetchJobs('ramp');
        expect(jobs[0].title).toBe('Padded Title');
    });

    it('extracts structured salary from compensation.summaryComponents when present', async () => {
        mockFetchOnce(fixture);
        const jobs = await ashbyAdapter.fetchJobs('ramp');
        const withComp = fixture.jobs.find(j =>
            j.compensation?.summaryComponents?.some((c: { compensationType: string }) => c.compensationType === 'Salary')
        );
        if (withComp) {
            const normalized = jobs.find(j => j.externalId === withComp.id);
            expect(normalized?.salaryMin).not.toBeNull();
            expect(normalized?.salaryMax).not.toBeNull();
        }
    });

    it('leaves salary null when no compensation data is present', async () => {
        mockFetchOnce({ jobs: [{ ...fixture.jobs[0], compensation: null }], apiVersion: fixture.apiVersion });
        const jobs = await ashbyAdapter.fetchJobs('ramp');
        expect(jobs[0].salaryMin).toBeNull();
        expect(jobs[0].salaryMax).toBeNull();
    });

    it('trusts isRemote over parsing workplaceType', async () => {
        mockFetchOnce({ jobs: [{ ...fixture.jobs[0], isRemote: true, workplaceType: 'OnSite' }], apiVersion: fixture.apiVersion });
        const jobs = await ashbyAdapter.fetchJobs('ramp');
        expect(jobs[0].remote).toBe(true);
    });

    it('throws loudly when the response no longer matches the expected shape', async () => {
        mockFetchOnce({ postings: [] });
        await expect(ashbyAdapter.fetchJobs('ramp')).rejects.toThrow();
    });

    // Regression: found live against the "ellipsislabs" board during Phase 3 seed
    // validation. isRemote/workplaceType can be an explicit `null`, not just absent --
    // z.boolean().optional() rejects that (it only allows boolean | undefined).
    it('accepts an explicit null for isRemote/workplaceType and falls back to false', async () => {
        mockFetchOnce({ jobs: [{ ...fixture.jobs[0], isRemote: null, workplaceType: null }], apiVersion: fixture.apiVersion });
        const jobs = await ashbyAdapter.fetchJobs('ellipsislabs');
        expect(jobs[0].remote).toBe(false);
    });
});
