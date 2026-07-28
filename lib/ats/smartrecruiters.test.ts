import { describe, it, expect, afterEach, vi } from 'vitest';
import { smartrecruitersAdapter } from './smartrecruiters';
import { mockFetchByUrl } from './test-helpers';
import listFixture from './__fixtures__/smartrecruiters-list.json';
import detailFixtures from './__fixtures__/smartrecruiters-details.json';

afterEach(() => vi.unstubAllGlobals());

function mockListAndDetails() {
    mockFetchByUrl(url => {
        if (url.includes('/postings?')) return { body: listFixture };
        const id = url.split('/postings/')[1];
        const detail = detailFixtures.find(d => d.id === id);
        if (!detail) throw new Error(`no detail fixture for id ${id}`);
        return { body: detail };
    });
}

describe('smartrecruitersAdapter', () => {
    it('fans out one detail request per list item and normalizes all of them', async () => {
        mockListAndDetails();
        const jobs = await smartrecruitersAdapter.fetchJobs('BoschGroup');
        expect(jobs).toHaveLength(listFixture.content.length);
    });

    it('pulls applyUrl from the detail response, not the list response', async () => {
        mockListAndDetails();
        const jobs = await smartrecruitersAdapter.fetchJobs('BoschGroup');
        const detail = detailFixtures[0];
        const job = jobs.find(j => j.externalId === detail.id);
        expect(job?.applyUrl).toBe(detail.applyUrl ?? detail.postingUrl);
    });

    it('builds descriptionHtml from jobAd.sections', async () => {
        mockListAndDetails();
        const jobs = await smartrecruitersAdapter.fetchJobs('BoschGroup');
        const withSections = detailFixtures.find(d => d.jobAd?.sections && Object.keys(d.jobAd.sections).length > 0);
        const job = jobs.find(j => j.externalId === withSections?.id);
        expect(job?.descriptionHtml).toBeTruthy();
        expect(job?.descriptionText).not.toMatch(/<[^>]*>/);
    });

    it('reads the remote flag from location.remote', async () => {
        mockListAndDetails();
        const jobs = await smartrecruitersAdapter.fetchJobs('BoschGroup');
        listFixture.content.forEach(item => {
            const job = jobs.find(j => j.externalId === item.id);
            expect(job?.remote).toBe(item.location?.remote === true);
        });
    });

    it('never guesses a salary -- always null', async () => {
        mockListAndDetails();
        const jobs = await smartrecruitersAdapter.fetchJobs('BoschGroup');
        expect(jobs.every(j => j.salaryMin === null && j.salaryMax === null)).toBe(true);
    });

    it('excludes postings the detail call marks inactive', async () => {
        mockFetchByUrl(url => {
            if (url.includes('/postings?')) return { body: listFixture };
            const id = url.split('/postings/')[1];
            const detail = detailFixtures.find(d => d.id === id);
            if (!detail) throw new Error(`no detail fixture for id ${id}`);
            return { body: id === listFixture.content[0].id ? { ...detail, active: false } : detail };
        });
        const jobs = await smartrecruitersAdapter.fetchJobs('BoschGroup');
        expect(jobs.find(j => j.externalId === listFixture.content[0].id)).toBeUndefined();
    });

    it('paginates using totalFound until content is exhausted', async () => {
        const page1 = { offset: 0, limit: 1, totalFound: 2, content: [listFixture.content[0]] };
        const page2 = { offset: 1, limit: 1, totalFound: 2, content: [listFixture.content[1]] };
        let listCalls = 0;
        mockFetchByUrl(url => {
            if (url.includes('/postings?')) {
                listCalls += 1;
                return { body: listCalls === 1 ? page1 : page2 };
            }
            const id = url.split('/postings/')[1];
            const detail = detailFixtures.find(d => d.id === id)!;
            return { body: detail };
        });
        const jobs = await smartrecruitersAdapter.fetchJobs('BoschGroup');
        expect(listCalls).toBe(2);
        expect(jobs).toHaveLength(2);
    });

    it('throws loudly when the list response no longer matches the expected shape', async () => {
        mockFetchByUrl(() => ({ body: { results: [] } }));
        await expect(smartrecruitersAdapter.fetchJobs('BoschGroup')).rejects.toThrow();
    });
});
