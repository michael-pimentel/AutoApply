import { expect, it } from 'vitest';
import { jobFromPage, jobsOnPage } from './capture';

it('reads LinkedIn cards once each, with the tidy address', () => {
    const r = jobsOnPage({ url: 'https://www.linkedin.com/jobs/search/?keywords=x', title: '', cards: [
        { href: 'https://www.linkedin.com/jobs/view/4012345678/?eBP=abc&trk=x', title: 'Software Engineer Intern Software Engineer Intern with verification', company: 'Acme', location: 'San Jose, CA (On-site)' },
        { href: 'https://www.linkedin.com/jobs/view/software-engineer-at-acme-4012345678?position=1', title: 'Software Engineer Intern', company: 'Acme' },
        { href: 'https://evil.example/jobs/view/4012345679/', title: 'Nope nope', company: 'Evil' },
    ] });
    expect(r?.source).toBe('linkedin');
    expect(r?.listings).toMatchObject([{ id: '4012345678', url: 'https://www.linkedin.com/jobs/view/4012345678/', title: 'Software Engineer Intern', company: 'Acme', locations: ['San Jose, CA'], category: 'internship' }]);
});
it('reads Indeed cards', () => expect(jobsOnPage({ url: 'https://www.indeed.com/jobs?q=x', title: '', cards: [{ href: 'https://www.indeed.com/rc/clk?jk=0123456789abcdef&bb=1', jk: '0123456789abcdef', title: 'full details of Junior Developer', company: 'Foo', location: 'Modesto, CA 95354' }] })?.listings)
    .toMatchObject([{ url: 'https://www.indeed.com/viewjob?jk=0123456789abcdef', title: 'Junior Developer', company: 'Foo', locations: ['Modesto, CA 95354'] }]));
it('works out company and place from the card text', () => expect(jobsOnPage({ url: 'https://app.joinhandshake.com/job-search', title: '', cards: [{ href: 'https://app.joinhandshake.com/job-search/9876543?page=1', title: 'Software Intern', lines: ['New', 'Initech', 'Software Intern', '$30 an hour', 'Oakland, CA', '3 days ago'] }] })?.listings)
    .toMatchObject([{ id: '9876543', company: 'Initech', locations: ['Oakland, CA'] }]));
it('leaves other sites alone', () => expect(jobsOnPage({ url: 'https://example.com', title: '', cards: [] })).toBeNull());
it('reads one posting from its structured data', () => expect(jobFromPage({ url: 'https://acme.com/jobs/1?utm_source=x', title: 'x', ld: ['{bad', JSON.stringify({ '@type': 'JobPosting', title: 'Engineer I', hiringOrganization: { name: 'Acme' }, datePosted: '2026-12-30', jobLocation: { address: { addressLocality: 'Fremont', addressRegion: 'CA' } }, description: '<p>Hi</p>' })] }))
    .toMatchObject({ url: 'https://acme.com/jobs/1', title: 'Engineer I', company: 'Acme', locations: ['Fremont, CA'], descriptionHtml: '<p>Hi</p>' }));
it('falls back to the page heading', () => expect(jobFromPage({ url: 'https://careers.acme.com/apply/5', title: 'Software Engineer | Acme', heading: 'Software Engineer' })).toMatchObject({ title: 'Software Engineer', company: 'Acme' }));
it('does not take a form step for the job', () => expect(jobFromPage({ url: 'https://careers.acme.com/apply/5', title: 'Apply | Engineer I', heading: 'Your information', site: 'Acme' })).toMatchObject({ title: 'Engineer I', company: 'Acme' }));
