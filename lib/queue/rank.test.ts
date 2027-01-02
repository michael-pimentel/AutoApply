import { describe, expect, it } from 'vitest';
import { dedupeKey, fitOf, spreadCompanies } from './today';
import { regionOf } from '../filter/region';
import { categorizeTitle } from '../ingest';

const now = new Date();
const base = { heuristicScore: 30, region: 'other' as const, isLocal: false, level: 'newgrad' as const, field: 'software' as const, read: true, applyAts: 'WORKDAY', postedAt: now, firstSeenAt: now, title: 'Software Engineer' };
const fit = (over: object) => fitOf({ ...base, ...over }).fit;

describe('fitOf', () => {
    it('puts the Bay Area first, then California, then remote', () => {
        expect(fit({ region: 'bay' })).toBeGreaterThan(fit({ region: 'ca' }));
        expect(fit({ region: 'ca' })).toBeGreaterThan(fit({ region: 'remote' }));
        expect(fit({ region: 'remote' })).toBeGreaterThan(fit({}));
    });
    it('puts a California entry-level job above an experienced one in the Bay Area', () => {
        expect(fit({ region: 'ca', level: 'entry' })).toBeGreaterThan(fit({ region: 'bay', level: 'experienced', minYears: 3 }));
    });
    it('sinks jobs you can\'t apply to', () => expect(fit({ region: 'bay', ruledOut: 'Current students only' })).toBeLessThan(fit({})));
    it('prefers fresh postings', () => expect(fit({})).toBeGreaterThan(fit({ postedAt: new Date(Date.now() - 60 * 86_400_000) })));
    it('says why', () => expect(fitOf({ ...base, region: 'bay', minYears: 0 }).why).toEqual(expect.arrayContaining(['Bay Area', 'New-grad role', 'No experience asked'])));
});

describe('regionOf', () => {
    it.each([
        ['San Francisco, CA', 'bay'], ['Santa Clara, CA; Austin, TX', 'bay'], ['San Jose', 'bay'], ['Livermore, CA', 'bay'], ['Los Angeles, CA', 'ca'], ['Modesto, CA', 'ca'],
        ['Richmond, VA', 'other'], ['Dublin, Ireland', 'other'], ['Concord, NH', 'other'], ['Austin, TX', 'other'], ['Remote, United States', 'remote'], ['Remote - California', 'ca'], ['US, CA, Santa Clara', 'bay'],
    ])('%s -> %s', (place, region) => expect(regionOf(place, false)).toBe(region));
});

describe('categorizeTitle', () => {
    it.each([
        ['Software Engineer Intern', 'internship'],
        ['International Sales Engineer', null],
        ['Software Engineer, New Grad', 'newgrad'],
        ['Software Engineer I', 'newgrad'],
        ['Software Engineer II', null],
        ['Entry-Level Developer', 'newgrad'],
    ])('%s -> %s', (title, cat) => expect(categorizeTitle(title)).toBe(cat));
});

describe('one company at a time', () => {
    it('treats per-campus copies as one job but keeps teams apart', () => {
        expect(dedupeKey('DMC', 'Entry Level Software Engineer (UIUC Spring 2027)')).toBe(dedupeKey('DMC', 'Entry Level Software Engineer (Texas A&M Spring 2027)'));
        expect(dedupeKey('X', 'Engineer (Backend)')).not.toBe(dedupeKey('X', 'Engineer (Frontend)'));
        expect(dedupeKey('X', 'C++ Developer')).not.toBe(dedupeKey('X', 'C# Developer'));
    });
    it('sinks a company\'s third role below others', () => {
        const out = spreadCompanies([{ company: 'A', rank: 70 }, { company: 'A', rank: 70 }, { company: 'A', rank: 70 }, { company: 'B', rank: 65 }]);
        expect(out.map(j => j.company)).toEqual(['A', 'A', 'B', 'A']);
    });
});
