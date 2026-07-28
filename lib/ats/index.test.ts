import { describe, it, expect, afterEach, vi } from 'vitest';
import { fetchJobs } from './index';
import { mockFetchOnce } from './test-helpers';
import greenhouseFixture from './__fixtures__/greenhouse.json';
import leverFixture from './__fixtures__/lever.json';

afterEach(() => vi.unstubAllGlobals());

describe('fetchJobs dispatcher', () => {
    it('routes GREENHOUSE to the greenhouse adapter', async () => {
        mockFetchOnce(greenhouseFixture);
        const jobs = await fetchJobs({ ats: 'GREENHOUSE', token: 'stripe' });
        expect(jobs).toHaveLength(greenhouseFixture.jobs.length);
    });

    it('routes LEVER to the lever adapter', async () => {
        mockFetchOnce(leverFixture);
        const jobs = await fetchJobs({ ats: 'LEVER', token: 'palantir' });
        expect(jobs).toHaveLength(leverFixture.length);
    });
});
