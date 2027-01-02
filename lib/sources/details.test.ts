import { describe, expect, it } from 'vitest';
import { apiFor, jobPostingHtml } from './details';

describe('apiFor', () => {
    it.each([
        ['https://job-boards.greenhouse.io/acme/jobs/123?gh_src=x', 'https://boards-api.greenhouse.io/v1/boards/acme/jobs/123'],
        ['https://jobs.lever.co/acme/1c81-5e6/apply', 'https://api.lever.co/v0/postings/acme/1c81-5e6'],
        ['https://acme.wd5.myworkdayjobs.com/en-US/Careers/job/Austin-TX/Dev_R1/apply', 'https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers/job/Austin-TX/Dev_R1'],
        ['https://acme.wd1.myworkdayjobs.com/Careers/job/Dev_R1', 'https://acme.wd1.myworkdayjobs.com/wday/cxs/acme/Careers/job/Dev_R1'],
    ])('%s', (url, api) => expect(apiFor(url)?.url).toBe(api));
    it('reads other sites as pages', () => expect(apiFor('https://careers.example.com/jobs/1')).toBeNull());
});

describe('jobPostingHtml', () => {
    it('reads the embedded job posting', () => {
        const page = `<script type="application/ld+json">{"@graph":[{"@type":"JobPosting","description":"&lt;p&gt;2 years&lt;/p&gt;"}]}</script>`;
        expect(jobPostingHtml(page)).toBe('<p>2 years</p>');
    });
    it('falls back to marked-up pages, and ignores pages with neither', () => {
        expect(jobPostingHtml(`<div itemprop="description"><p>${'We build things. '.repeat(20)}</p></div><footer>Legal</footer>`)).not.toContain('Legal');
        expect(jobPostingHtml('<p>nothing</p>')).toBeNull();
    });
});
