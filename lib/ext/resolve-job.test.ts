import { describe, it, expect } from 'vitest';
import { parseJobUrl } from './resolve-job';

describe('parseJobUrl', () => {
    it.each([
        ['https://job-boards.greenhouse.io/flowtraders/jobs/8047166', { ats: 'GREENHOUSE', token: 'flowtraders', externalId: '8047166' }],
        ['https://boards.greenhouse.io/virtu/jobs/8547254002?gh_src=abc#app', { ats: 'GREENHOUSE', token: 'virtu', externalId: '8547254002' }],
        ['https://boards.greenhouse.io/embed/job_app?for=stripe&token=7975026', { ats: 'GREENHOUSE', token: 'stripe', externalId: '7975026' }],
        ['https://stripe.com/jobs/listing/swe-intern/7975026?gh_jid=7975026', { ats: 'GREENHOUSE', token: null, externalId: '7975026' }],
        ['https://jobs.lever.co/acme/0b8c4f13-c8bd-4987-b3b3-0c1adb57c6d8/apply', { ats: 'LEVER', token: 'acme', externalId: '0b8c4f13-c8bd-4987-b3b3-0c1adb57c6d8' }],
        ['https://jobs.ashbyhq.com/notion/85947779-6B87-466a-98bc-30a640448c28/application', { ats: 'ASHBY', token: 'notion', externalId: '85947779-6b87-466a-98bc-30a640448c28' }],
    ])('parses %s', (url, expected) => {
        expect(parseJobUrl(url)).toEqual(expected);
    });

    it.each([
        'https://jobs.lever.co/acme',
        'https://jobs.ashbyhq.com/notion',
        'https://job-boards.greenhouse.io/flowtraders',
        'https://example.com/careers/123',
        'not a url',
    ])('returns null for %s', url => {
        expect(parseJobUrl(url)).toBeNull();
    });
});
