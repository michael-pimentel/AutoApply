import { describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '@prisma/client';
import { matchOption, resolveField, type AnswerContext } from './answers';
import type { FormField } from './extract';

const profile = {
    firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', phone: '555-0100', linkedin: 'https://linkedin.com/in/ada',
    university: 'UC Davis', degree: 'Bachelor of Science', major: 'Computer Science', gpa: '3.2',
    graduationMonth: 'June', graduationYear: '2025', location: 'Modesto, CA', country: 'United States',
    workAuthorization: null, requireSponsorship: null, willingToRelocate: null, over18: null,
    gender: 'Decline to self-identify', hispanicLatino: 'Decline to self-identify', race: 'Decline to self-identify',
    veteranStatus: 'Decline to self-identify', disabilityStatus: 'Decline to self-identify',
} as unknown as UserProfile;

function ctx(bank: Record<string, string> = {}): AnswerContext {
    const complete = vi.fn(async () => ({ content: '{"answer":"","needsInput":true}' }));
    return {
        profile, bank: new Map(Object.entries(bank)), autoAcknowledgePrivacy: false, company: 'Acme',
        llm: {
            findBankAnswer: async () => null, loadProfile: async () => profile, loadResumeText: async () => '',
            job: null, provider: () => ({ name: 'fake', complete }),
        },
    };
}

const field = (label: string, extra: Partial<FormField> = {}): FormField => ({ aa: 'x', kind: 'text', label, required: true, ...extra });

describe('matchOption', () => {
    it('maps yes/no onto long options', () => expect(matchOption('Yes', ['No, I am not', 'Yes, I am authorized'])).toBe('Yes, I am authorized'));
    it('finds phone-country options', () => expect(matchOption('United States', ['Uganda+256', 'United States+1', 'United States Minor Outlying Islands+1'])).toBe('United States+1'));
    it('finds decline options', () => expect(matchOption('Decline to self-identify', ['Male', 'Female', "I don't wish to answer"])).toBe("I don't wish to answer"));
    it('matches on a distinctive word', () => expect(matchOption('Bachelor of Science', ["Associate's Degree", "Bachelor's Degree", "Master's Degree"])).toBe("Bachelor's Degree"));
    it('returns null when nothing fits', () => expect(matchOption('Purple', ['Yes', 'No'])).toBeNull());
});

describe('resolveField', () => {
    it('fills contact fields from the profile', async () => {
        expect((await resolveField(field('First Name*'), ctx())).value).toBe('Ada');
        expect((await resolveField(field('Email'), ctx())).value).toBe('ada@example.com');
    });

    it('does not treat a long question mentioning "mobile" as the phone field', async () => {
        const r = await resolveField(field('Please rank the following roles in order of preference: Backend, Mobile, Frontend, Data', { kind: 'textarea' }), ctx());
        expect(r.value).not.toBe('555-0100');
    });

    it('answers graduate GPA as not applicable', async () => {
        const r = await resolveField(field('GPA (Graduate)*', { kind: 'select', options: ['3.2 out of 4.0', 'Not applicable/Do not recall'] }), ctx());
        expect(r.value).toBe('Not applicable/Do not recall');
    });

    it('asks once for sponsorship instead of guessing, then reuses the saved answer', async () => {
        const f = field('Will you now or in the future require sponsorship?', { kind: 'radio', options: ['Yes', 'No'], optionIds: ['a', 'b'] });
        expect((await resolveField(f, ctx())).needs?.key).toBe('std:require_sponsorship');
        expect((await resolveField(f, ctx({ 'std:require_sponsorship': 'No' }))).value).toBe('No');
    });

    describe('work authorization and sponsorship', () => {
        const yn = (label: string) => field(label, { kind: 'select', options: ['Yes', 'No'] });
        const as = (workAuthorization: string | null, requireSponsorship: string | null, bank = {}) => ({ ...ctx(bank), profile: { ...profile, workAuthorization, requireSponsorship } as UserProfile });
        const citizen = as('US Citizen', 'No'); const student = as('OPT/CPT', 'Yes', { 'std:authorized_to_work_us': 'Yes' });
        it.each([
            ['Are you legally authorized to work in the United States without current or future sponsorship?*', 'Yes', 'No'],
            ['Are you able to work in the U.S. without the need for U.S. visa sponsorship?', 'Yes', 'No'],
            ['Can you confirm that you do not now, and will not in the future, require visa sponsorship?', 'Yes', 'No'],
            ['Will you now or in the future require sponsorship for employment visa status (e.g. H-1B)?', 'No', 'Yes'],
            ['Will you require sponsorship to be authorized to work in the U.S.?', 'No', 'Yes'],
            ['Do you need visa sponsorship?', 'No', 'Yes'],
            ['Is sponsorship required?', 'No', 'Yes'],
            ['Are you legally authorized to work in the U.S.?', 'Yes', 'Yes'],
        ])('%s', async (q, forCitizen, forStudent) => {
            expect((await resolveField(yn(q), citizen)).value).toBe(forCitizen);
            expect((await resolveField(yn(q), student)).value).toBe(forStudent);
        });
        it.each([
            'Are you authorized to work in the US, or will you require sponsorship?',
            'Are you authorized to work in the US? Will you require sponsorship?',
            'Are you legally authorized to work in Canada?',
            'Will you require sponsorship to work in the UK?',
            'What is your current visa status?',
            'Please state whether or not you require visa sponsorship',
        ])('leaves to you: %s', async q => {
            const r = await resolveField(yn(q), citizen);
            expect(r.value).toBeUndefined();
            expect(r.needs).toBeTruthy();
        });
        it('answers follow-ups about sponsorship with N/A when none is needed', async () => {
            const f = field('Should you require sponsorship in the future, please note below which visa', { required: true });
            expect((await resolveField(f, citizen)).value).toBe('N/A');
            expect((await resolveField(f, student)).needs).toBeTruthy();
        });
        it('answers the citizen question only when the profile settles it', async () => {
            const q = yn('Are you a US Citizen (Citizenship required for clearance purposes)?');
            expect((await resolveField(q, citizen)).value).toBe('Yes');
            expect((await resolveField(q, as('US Permanent Resident', 'No'))).needs).toBeTruthy();
            expect((await resolveField(yn('Are you a U.S. citizen or permanent resident?'), as('US Permanent Resident', 'No'))).value).toBe('Yes');
        });
        it('keeps a correction to this wording, never as the sponsorship answer', async () => {
            const q = 'Are you authorized to work in the US without sponsorship?';
            const key = (await resolveField(yn(q), citizen)).key!;
            expect(key).not.toMatch(/^std:/);
            expect((await resolveField(yn(q), as('US Citizen', 'No', { [key]: 'No' }))).value).toBe('No');
        });
        it('asks when two choices both start with Yes', async () => {
            const f = field('Are you authorized to work in the US?', { kind: 'select', options: ['Yes, with sponsorship', 'Yes, without sponsorship', 'No'] });
            expect((await resolveField(f, citizen)).needs).toBeTruthy();
        });
    });

    it('never guesses the essential-functions / accommodation question', async () => {
        const f = field('Can you perform all of the essential functions of this role with or without reasonable accommodations?', { kind: 'select', options: ['Yes', 'No'] });
        expect((await resolveField(f, ctx())).needs?.key).toBe('std:essential_functions');
    });

    it('says not enrolled after graduation', async () => {
        const r = await resolveField(field('Are you currently enrolled in a degree program?', { kind: 'radio', options: ['Yes', 'No'], optionIds: ['a', 'b'] }), ctx());
        expect(r.value).toBe('No');
    });

    it('fills self-ID from the stored decline value', async () => {
        const r = await resolveField(field('Gender', { required: false, kind: 'select', options: ['Male', 'Female', 'Decline To Self Identify'] }), ctx());
        expect(r.value).toBe('Decline To Self Identify');
    });

    it('leaves consent boxes to you unless auto-acknowledge is on', async () => {
        const f = field('I acknowledge the privacy policy', { kind: 'checkbox' });
        expect((await resolveField(f, ctx())).needs).toBeTruthy();
        expect((await resolveField(f, { ...ctx(), autoAcknowledgePrivacy: true })).check).toBe(true);
    });

    it('uploads the resume to the resume field', async () => {
        expect((await resolveField(field('Resume/CV', { kind: 'file' }), ctx())).file).toBe('resume');
    });
});
