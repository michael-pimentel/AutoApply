import { describe, expect, it } from 'vitest';
import { builtInCards, workdayLocation, workdayPosted, workdaySite } from './search';

describe('Workday', () => {
    it.each([
        ['US, CA, Santa Clara', '/job/US-CA-Santa-Clara/X_1', 'Santa Clara, CA'],
        ['2 Locations', '/job/US-CA-Santa-Clara/X_1', 'Santa Clara, CA'],
        ['San Jose, California, United States', '/job/a/X_1', 'San Jose, California, United States'],
        ['San Jose CA US', '/job/a/X_1', 'San Jose, CA'],
        ['CA - San Francisco', '/job/a/X_1', 'San Francisco, CA'],
        ['Hyderabad, India', '/job/a/X_1', 'Hyderabad, India'],
    ])('%s (%s) -> %s', (text, path, want) => expect(workdayLocation(text, path)).toBe(want));
    it('reads ages', () => {
        const now = Date.UTC(2027, 0, 10);
        expect(workdayPosted('Posted 3 Days Ago', now)).toEqual(new Date(Date.UTC(2027, 0, 7)));
        expect(workdayPosted('Posted Today', now)).toEqual(new Date(now));
        expect(workdayPosted('Posted 30+ Days Ago', now)).toEqual(new Date(now - 30 * 86_400_000));
    });
    it('finds the employer site in a link', () => {
        expect(workdaySite('https://intel.wd1.myworkdayjobs.com/en-US/External/job/x/y_1')).toEqual({ host: 'intel.wd1.myworkdayjobs.com', site: 'External' });
        expect(workdaySite('https://example.com/External')).toBeNull();
    });
});

it('reads Built In cards', () => {
    const card = `<div data-id="job-card"><a data-id="company-title" x="1"><span>Notion</span></a><h2><a href="/job/software-intern/123" target="_blank" data-id="job-card-title">Software Intern &amp; Co-op</a></h2><span>2 Days Ago</span><span>Hybrid</span><span>San Francisco, CA</span></div>`;
    expect(builtInCards(card, 'x')).toMatchObject([{ id: '123', company: 'Notion', title: 'Software Intern & Co-op', locations: ['San Francisco, CA'], category: 'internship' }]);
});
