import { describe, expect, it } from 'vitest';
import { canAutoApply, detectApplyAts } from './apply-ats';

describe('detectApplyAts', () => {
    it.each([
        ['https://job-boards.greenhouse.io/spacex/jobs/1', 'GREENHOUSE'],
        ['https://boards.greenhouse.io/embed/job_app?token=1', 'GREENHOUSE'],
        ['https://careers.acme.com/jobs?gh_jid=123', 'GREENHOUSE'],
        ['https://jobs.lever.co/veeva/abc/apply', 'LEVER'],
        ['https://jobs.ashbyhq.com/kin/uuid/application', 'ASHBY'],
        ['https://hpe.wd5.myworkdayjobs.com/Jobs/job/1', 'WORKDAY'],
        ['https://www.governmentjobs.com/careers/stanislaus/jobs/1', 'NEOGOV'],
        ['https://amazon.jobs/en/jobs/1', 'OTHER'],
    ])('%s -> %s', (url, ats) => expect(detectApplyAts(url)).toBe(ats));

    it('only auto-applies to Greenhouse, Lever and Ashby', () => {
        expect(canAutoApply('GREENHOUSE')).toBe(true);
        expect(canAutoApply('WORKDAY')).toBe(false);
        expect(canAutoApply(null)).toBe(false);
    });
});
