import { describe, expect, it } from 'vitest';
import { minYearsRequired } from './experience';
import { boardFromUrl, boardsFromListings } from '../sources/discover';
import { postingKey } from '../queue/posting-key';

describe('minYearsRequired', () => {
    it.each([
        ['You have 5+ years of professional software experience', 5],
        ['0-2 years of experience in software', 0],
        ['1 – 3 years experience', 1],
        ['Minimum of 4 years working with Java. 2+ years of AWS experience', 4],
        ['Founded 10 years ago. Requires 2 years of experience', 2],
        ['Must be 18 years old', null],
        ['Our team has 15 years of combined experience', null],
        ['Bachelor degree in CS', null],
        [null, null],
    ])('%s -> %s', (t, n) => expect(minYearsRequired(t)).toBe(n));
});

describe('boardFromUrl', () => {
    it.each([
        ['https://job-boards.greenhouse.io/atoms/jobs/892', 'GREENHOUSE', 'atoms'],
        ['https://boards.greenhouse.io/embed/job_app?for=acme&token=12', 'GREENHOUSE', 'acme'],
        ['https://jobs.lever.co/veeva/abc/apply', 'LEVER', 'veeva'],
        ['https://jobs.ashbyhq.com/Foo%20Bar/123', 'ASHBY', 'Foo Bar'],
    ])('%s', (url, ats, token) => expect(boardFromUrl(url)).toEqual({ ats, token }));
    it('ignores job-id embeds and other sites', () => {
        expect(boardFromUrl('https://boards.greenhouse.io/embed/job_app?token=7975026')).toBeNull();
        expect(boardFromUrl('https://x.wd5.myworkdayjobs.com/a')).toBeNull();
    });
    it('dedupes tokens ignoring case', () => expect(boardsFromListings([
        { company: 'Etched', url: 'https://jobs.ashbyhq.com/Etched/1' }, { company: 'Etched', url: 'https://jobs.ashbyhq.com/etched/2' },
    ])).toHaveLength(1));
});

describe('postingKey', () => {
    it('is the same for one posting reached through different links', () => {
        expect(postingKey('https://boards.greenhouse.io/spacex/jobs/8968043002?gh_jid=8968043002')).toBe(postingKey('https://job-boards.greenhouse.io/spacex/jobs/8968043002'));
        expect(postingKey('https://acme.com/careers?gh_jid=8968043002')).toBe(postingKey('https://job-boards.greenhouse.io/acme/jobs/8968043002'));
        expect(postingKey('https://jobs.lever.co/veeva/9ec61f1b-1eeb-44c8-8be2-f25167b83267/apply?utm_source=x')).toBe(postingKey('https://jobs.lever.co/veeva/9ec61f1b-1eeb-44c8-8be2-f25167b83267'));
        expect(postingKey('https://a.com/jobs/1?utm_source=Simplify&ref=Simplify')).toBe(postingKey('https://a.com/jobs/1'));
    });
    it('keeps different postings apart', () => expect(postingKey('https://a.com/job?id=1')).not.toBe(postingKey('https://a.com/job?id=2')));
});
