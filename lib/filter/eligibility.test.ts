import { describe, expect, it } from 'vitest';
import { fieldOf, levelOf, ruledOutBy, studentsOnly, termIsOver, termsOf } from './eligibility';
import { minYearsRequired } from './experience';
import { statesIn } from './location';

const level = (title: string, category: string | null, minYears: number | null) => levelOf({ title, category, minYears });

describe('levelOf', () => {
    it('does not trust a feed’s "new grad" tag when the posting asks for years', () => {
        expect(level('Software Engineer', 'newgrad', 3)).toBe('experienced');
        expect(level('Junior AI Engineer', 'newgrad', 2)).toBe('experienced');
    });
    it('sorts early-career titles', () => {
        expect(level('Software Engineer, New Grad', null, null)).toBe('newgrad');
        expect(level('Software Engineer', 'newgrad', null)).toBe('newgrad');
        expect(level('Junior Developer', 'newgrad', null)).toBe('entry');
        expect(level('Software Engineer I', null, null)).toBe('entry');
        expect(level('Software Engineer', null, 1)).toBe('entry');
        expect(level('ML Intern', 'internship', 2)).toBe('internship');
    });
    it('says so when the posting gives no level', () => {
        expect(level('Software Engineer', null, null)).toBe('unstated');
        expect(level('Software Engineer 1 - 4, Radar', null, null)).toBe('unstated');
        expect(level('Software Engineer 2', 'newgrad', null)).toBe('experienced');
        expect(level('Software Engineer 2', 'newgrad', 0)).toBe('newgrad');
    });
});

describe('studentsOnly', () => {
    it.each([
        'You are currently enrolled in a Bachelor’s program in Computer Science.',
        'Must be currently pursuing a degree in CS and returning to school in the fall.',
        'Rising junior or senior in computer science.',
        'You are currently enrolled in a university program and have completed 60 credits.',
        'Candidates: A PhD student with a strong research background',
    ])('yes: %s', t => expect(studentsOnly(t)).toBe(true));
    it.each([
        'Currently pursuing or recently completed a BS in Computer Science.',
        'You have a BS in CS or are currently pursuing one.',
        'Recent graduates or students currently enrolled in a CS program.',
        'Bachelor’s degree in Computer Science.',
    ])('no: %s', t => expect(studentsOnly(t)).toBe(false));
});

describe('terms, degrees, fields, places', () => {
    it('reads terms and knows when they are over', () => {
        expect(termsOf('SWE Intern (Summer 2027)', [])).toEqual(['Summer 2027']);
        expect(termsOf('2027 Summer Intern', [])).toEqual(['Summer 2027']);
        const now = new Date('2027-01-01');
        expect(termIsOver(['Fall 2026'], now)).toBe(true);
        expect(termIsOver(['Fall 2026', 'Summer 2027'], now)).toBe(false);
        expect(termIsOver(['Spring 2027'], now)).toBe(false);
        expect(termIsOver([], now)).toBe(false);
    });
    it('rules out what you can’t apply to', () => {
        const j = { title: 'SWE Intern', studentsOnly: true, degrees: [] as string[] };
        expect(ruledOutBy(j, true)).toBe('Current students only');
        expect(ruledOutBy(j, false)).toBeNull();
        expect(ruledOutBy({ ...j, studentsOnly: false, degrees: ['Master’s'] }, true)).toMatch(/master/);
        expect(ruledOutBy({ ...j, studentsOnly: false, degrees: ["Bachelor's", "Master's"] }, true)).toBeNull();
    });
    it('sorts titles into fields', () => {
        expect(fieldOf('Machine Learning Engineer')).toBe('ai');
        expect(fieldOf('Backend Developer')).toBe('software');
        expect(fieldOf('Embedded Software Engineer')).toBe('embedded');
    });
    it('finds states', () => {
        expect(statesIn('Seattle, WA; Chicago, IL')).toEqual(['WA', 'IL']);
        expect(statesIn('Livermore, California, United States')).toEqual(['CA']);
        expect(statesIn('Washington, DC')).toEqual(['DC']);
        expect(statesIn('New York')).toEqual(['NY']);
        expect(statesIn('Remote - US')).toEqual([]);
    });
});

describe('minYearsRequired, spelled out', () => {
    it.each([
        ['Three (3) or more years of experience in software', 3],
        ['two to four years of professional experience', 2],
        ['No prior experience required', 0],
        ['We hire great people', null],
        ['1&#43; years of experience in C&#43;&#43; development', 1],
        ['Bachelor’s degree in computer science, engineering, math, or STEM discipline; OR 2+ years of professional software engineering experience', null],
        ['Bachelor’s degree and 2+ years of professional experience', 2],
    ])('%s', (t, n) => expect(minYearsRequired(t)).toBe(n));
});
