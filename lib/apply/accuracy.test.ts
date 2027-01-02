/**
 * The applier must never put a wrong answer on a real application: these cover the
 * cases that went wrong (graduate GPAs, guessed personal history, loose profile matches)
 * and the checker / read-back safety nets.
 */
import { describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@prisma/client';
import { companyKey, degreeLevelOf, heldLevel, isYesNoQuestion, matchOption, profileAnswer, resolveField, type AnswerContext } from './answers';
import { checkAnswers, parseFlags, sameValue, type CheckItem } from './verify';
import type { FormField } from './extract';

const profile = {
    firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', phone: '555-0100',
    university: 'UC Davis', degree: 'Bachelor of Science', major: 'Computer Science', gpa: '3.2',
    graduationMonth: 'June', graduationYear: '2025', location: 'Modesto, CA', yearsOfExperience: '1',
    currentCompany: 'Self-employed', referralSource: 'Company website',
} as unknown as UserProfile;

/** The fake model would happily answer "No" -- the rules must stop it from being asked. */
function ctx(bank: Record<string, string> = {}, extra: Partial<AnswerContext> = {}): AnswerContext & { llmCalls: () => number } {
    const complete = vi.fn(async () => ({ content: '{"answer":"No","needsInput":false}' }));
    return {
        profile, bank: new Map(Object.entries(bank)), autoAcknowledgePrivacy: false, company: 'Acme',
        llm: {
            findBankAnswer: async () => null, loadProfile: async () => profile, loadResumeText: async () => '',
            job: null, provider: () => ({ name: 'fake', complete }),
        },
        llmCalls: () => complete.mock.calls.length,
        ...extra,
    };
}
const field = (label: string, extra: Partial<FormField> = {}): FormField => ({ aa: 'x', kind: 'text', label, required: true, ...extra });

describe('degree-level questions', () => {
    it.each([
        ['Graduate GPA', 'master'], ['GPA (Graduate)', 'master'], ["Master's Degree GPA", 'master'], ['Doctorate GPA', 'doctorate'],
        ['Doctoral GPA', 'doctorate'], ['PhD Cumulative GPA', 'doctorate'], ['Graduate school attended', 'master'],
        ['Undergraduate GPA', 'bachelor'], ['GPA', null], ['Graduation date', null], ['Are you a new graduate?', null],
    ])('%s -> %s', (label, level) => expect(degreeLevelOf(label)).toBe(level));

    it('knows the applicant holds a bachelor', () => expect(heldLevel(profile)).toBe('bachelor'));

    it.each(['Graduate GPA', 'Doctoral GPA', "Master's Degree GPA", 'PhD Cumulative GPA', 'GPA (Doctorate)'])('answers N/A for "%s"', async label => {
        expect((await resolveField(field(label), ctx())).value).toBe('N/A');
    });

    it('picks the N/A option on a dropdown', async () => {
        const r = await resolveField(field('Graduate GPA', { kind: 'select', options: ['3.2-4.0', '3.0-3.49', 'Not applicable'] }), ctx());
        expect(r.value).toBe('Not applicable');
    });

    it('finds N/A wording anywhere in the option ("Other/Not Applicable")', async () => {
        const r = await resolveField(field('GPA (Graduate)', { kind: 'select', options: ['Other/Not Applicable', '4.0 out of 4.0', '3.2 out of 4.0'] }), ctx());
        expect(r.value).toBe('Other/Not Applicable');
    });

    it('asks when a required dropdown has no N/A option', async () => {
        const r = await resolveField(field('Graduate GPA', { kind: 'select', options: ['3.2-4.0', '3.0-3.49'] }), ctx());
        expect(r.needs).toBeTruthy();
    });

    it('still fills the undergrad GPA', async () => {
        expect((await resolveField(field('Undergraduate GPA'), ctx())).value).toBe('3.2');
        expect((await resolveField(field('GPA'), ctx())).value).toBe('3.2');
    });

    it('answers No to "Do you have a master\'s degree?"', async () => {
        expect((await resolveField(field("Do you have a master's degree?", { kind: 'radio', options: ['Yes', 'No'] }), ctx())).value).toBe('No');
    });
});

describe('personal history is never guessed', () => {
    it.each([
        'Have you ever been terminated from employment or asked to resign by an employer?',
        'Are you related to anyone who works for Acme? If yes, please provide information.',
        'Were you referred by a current employee?',
        'Are you willing to undergo a background check?',
        'How did you hear about the position?',
        'Have you previously applied to Acme?',
    ])('asks once: %s', async label => {
        const c = ctx();
        const r = await resolveField(field(label, { kind: 'textarea' }), c);
        expect(r.needs?.key).toMatch(/^std:/);
        expect(c.llmCalls()).toBe(0);
    });

    it('uses the one-time answer afterwards', async () => {
        const r = await resolveField(field('Have you ever been terminated?', { kind: 'radio', options: ['Yes', 'No'] }), ctx({ 'std:terminated_before': 'No' }));
        expect(r.value).toBe('No');
    });

    it('says Yes to "applied before" when AutoApply already applied there', async () => {
        const r = await resolveField(field('Have you previously applied to Acme?', { kind: 'radio', options: ['Yes', 'No'] }), ctx({ 'std:previously_applied_here': 'No' }, { appliedBeforeHere: true }));
        expect(r.value).toBe('Yes');
    });

    it('no longer uses the made-up referral source', async () => {
        const r = await resolveField(field('How did you hear about us?', { kind: 'select', options: ['ESRT Career Site', 'LinkedIn', 'Other'] }), ctx());
        expect(r.needs).toBeTruthy();
    });
});

describe('profile matching is strict', () => {
    it('does not answer yes/no questions with profile values', () => {
        expect(isYesNoQuestion('Did you attend college?')).toBe(true);
        expect(profileAnswer('Did you attend college?', field('Did you attend college?'), profile)).toBeNull();
        expect(profileAnswer('Are you located in the Bay Area?', field('x'), profile)).toBeNull();
    });
    it('does not use total experience for a specific skill', () => {
        expect(profileAnswer('How many years of Python experience do you have?', field('x'), profile)).toBeNull();
        expect(profileAnswer('Years of experience', field('x'), profile)?.value).toBe('1');
    });
    it('does not treat "organization" questions as your employer', () => {
        expect(profileAnswer('Professional organizations you belong to', field('x'), profile)).toBeNull();
    });
    it('marks verbatim contact fields as trusted, inferred ones as not', () => {
        expect(profileAnswer('Email', field('Email'), profile)?.trusted).toBe(true);
        expect(profileAnswer('School', field('School'), profile)?.trusted).toBe(false);
    });
    it('a correction for one company wins only there', async () => {
        const key = companyKey('gpa', 'Acme');
        expect((await resolveField(field('GPA'), ctx({ [key]: 'N/A' }))).value).toBe('N/A');
        expect((await resolveField(field('GPA'), ctx({ [key]: 'N/A' }, { company: 'Other Co' }))).value).toBe('3.2');
    });
});

describe('answer checker', () => {
    const items: CheckItem[] = [
        { i: 0, question: 'Doctorate GPA', answer: '3.2', source: 'profile' },
        { i: 1, question: 'Why us?', answer: 'Because...', source: 'llm' },
    ];
    it('reads flags', () => {
        expect(parseFlags('{"flags":[{"i":0,"reason":"No doctorate","suggestion":"N/A"}]}', items)).toEqual([{ i: 0, reason: 'No doctorate', suggestion: 'N/A' }]);
        expect(parseFlags('{"flags":[]}', items)).toEqual([]);
    });
    it('ignores flags for unknown items and rejects junk', () => {
        expect(parseFlags('{"flags":[{"i":7,"reason":"x"}]}', items)).toEqual([]);
        expect(parseFlags('looks fine to me', items)).toBeNull();
    });
    it('holds back AI answers when the checker fails', async () => {
        const provider = () => ({ name: 'down', complete: async () => { throw new Error('503'); } });
        const res = await checkAnswers(items, { profile, resumeText: '', job: { title: 't', company: 'c' }, provider });
        expect(res.checked).toBe(false);
        expect(res.flags.map(f => f.i)).toEqual([1]);
    });
});

describe('option matching', () => {
    it('never matches a separator line', () => expect(matchOption('N/A', ['-------------------', '1600', 'Did not take'])).toBeNull());
    it('does not read "No" inside "another" or "not"', () => {
        expect(matchOption('No', ['I worked at a SpaceX facility for another employer', 'I have worked at SpaceX'])).toBeNull();
        expect(matchOption('No', ['Do not wish to disclose', 'Secret', 'Top Secret'])).toBeNull();
    });
    it('still maps No onto a No option', () => expect(matchOption('No', ['Yes, I have', 'No, I have not'])).toBe('No, I have not'));
    it('matches whole words', () => expect(matchOption('LinkedIn', ['ESRT Career Site', 'LinkedIn Jobs', 'Indeed'])).toBe('LinkedIn Jobs'));
});

describe('read-back comparison', () => {
    it.each([
        ['(209) 555-0100', '2095550100', 'text', true],
        ['Modesto, CA', 'Modesto, California, United States', 'combobox', true],
        ['Yes', 'Yes', 'radio', true],
        ['Yes', 'No', 'radio', false],
        ['Modesto, CA', 'Montreal, Quebec', 'combobox', false],
        ['3.2', '', 'text', false],
        ['Bachelor of Science', "Bachelor's Degree", 'select', false],
    ])('"%s" vs "%s" (%s) -> %s', (expected, actual, kind, same) => expect(sameValue(expected, actual, kind)).toBe(same));
});
