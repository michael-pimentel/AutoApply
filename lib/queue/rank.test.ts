import { describe, expect, it } from 'vitest';
import { dedupeKey, rankJob, spreadCompanies } from './today';
import { categorizeTitle } from '../ingest';

const base = { heuristicScore: 40, source: 'ats', isLocal: false, category: null, applyAts: 'WORKDAY', postedAt: new Date(), firstSeenAt: new Date(), title: 'Software Engineer' };

describe('rankJob', () => {
    it('boosts local and auto-apply jobs', () => {
        expect(rankJob({ ...base, isLocal: true })).toBeGreaterThan(rankJob(base));
        expect(rankJob({ ...base, applyAts: 'GREENHOUSE' })).toBeGreaterThan(rankJob(base));
    });
    it('ranks internships below new-grad roles', () => {
        expect(rankJob({ ...base, category: 'internship' })).toBeLessThan(rankJob({ ...base, category: 'newgrad' }));
    });
    it('prefers fresh postings', () => {
        expect(rankJob(base)).toBeGreaterThan(rankJob({ ...base, postedAt: new Date(Date.now() - 30 * 86_400_000) }));
    });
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
