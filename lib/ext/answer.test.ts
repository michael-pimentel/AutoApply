import { describe, it, expect, vi } from 'vitest';
import type { UserProfile } from '@prisma/client';
import { answerQuestion, parseDraft, type AnswerDeps } from './answer';
import { EEO_DECLINE } from '../profile/fields';
import type { ChatMessage } from '../llm/providers';

const PROFILE = {
    firstName: 'Ann',
    lastName: 'Lee',
    university: 'UC Santa Cruz',
    major: 'Computer Science',
    topSkills: 'TypeScript, Go',
    gender: 'Female',
    race: 'Asian',
    hispanicLatino: 'No',
    veteranStatus: 'I am not a protected veteran',
    disabilityStatus: 'Martian', // not a valid option -- must never be passed through
    earliestStartDate: new Date('2027-06-01T00:00:00Z'),
} as unknown as UserProfile;

function deps(overrides: Partial<AnswerDeps> & { reply?: string } = {}) {
    const complete = vi.fn(async (_messages: ChatMessage[]) => ({ content: overrides.reply ?? '{"answer": "Drafted.", "needsInput": false}' }));
    const d: AnswerDeps = {
        findBankAnswer: vi.fn(async () => null),
        loadProfile: vi.fn(async () => PROFILE),
        loadResumeText: vi.fn(async () => 'Built a Go service at Acme.'),
        job: { id: 'j1', title: 'SWE Intern', companyName: 'Stripe', descriptionText: 'Payments infra.' },
        provider: () => ({ name: 'fake', complete }),
        ...overrides,
    };
    return { d, complete };
}

describe('answerQuestion', () => {
    it('answers EEO questions from the stored profile value and never calls the LLM or the bank', async () => {
        const { d, complete } = deps();
        expect(await answerQuestion({ question: 'Gender' }, d)).toEqual({ source: 'profile', answer: 'Female', field: 'gender' });
        expect(await answerQuestion({ question: 'Are you Hispanic or Latino?' }, d)).toMatchObject({ answer: 'No' });
        expect(complete).not.toHaveBeenCalled();
        expect(d.findBankAnswer).not.toHaveBeenCalled();
    });

    it('falls back to "Decline to self-identify" for missing or invalid EEO values', async () => {
        const { d } = deps({ loadProfile: vi.fn(async () => null) });
        expect(await answerQuestion({ question: 'Race' }, d)).toMatchObject({ source: 'profile', answer: EEO_DECLINE });
        const { d: d2 } = deps();
        expect(await answerQuestion({ question: 'Disability Status' }, d2)).toMatchObject({ answer: EEO_DECLINE });
        expect(await answerQuestion({ question: 'Sexual orientation' }, d2)).toMatchObject({ answer: EEO_DECLINE });
    });

    it('skips consent and accommodation prompts entirely', async () => {
        const { d, complete } = deps();
        expect(await answerQuestion({ question: 'I agree to the privacy policy' }, d))
            .toEqual({ source: 'skip', answer: null, reason: 'consent' });
        expect(complete).not.toHaveBeenCalled();
    });

    it('returns a bank answer by normalized key without calling the LLM', async () => {
        const findBankAnswer = vi.fn(async (key: string) =>
            key === 'why stripe' ? { answer: 'Payments!', updatedAt: new Date('2026-09-01T00:00:00Z') } : null);
        const { d, complete } = deps({ findBankAnswer });
        expect(await answerQuestion({ question: 'Why Stripe? *' }, d))
            .toEqual({ source: 'bank', answer: 'Payments!', updatedAt: '2026-09-01T00:00:00.000Z' });
        expect(complete).not.toHaveBeenCalled();
    });

    it('drafts with profile, resume and job context but never sends EEO values to the LLM', async () => {
        const { d, complete } = deps();
        const result = await answerQuestion({ question: 'Why do you want this internship?', fieldType: 'textarea' }, d);
        expect(result).toEqual({ source: 'llm', answer: 'Drafted.' });

        const prompt = complete.mock.calls[0][0].map(m => m.content).join('\n');
        expect(prompt).toContain('UC Santa Cruz');
        expect(prompt).toContain('Built a Go service at Acme.');
        expect(prompt).toContain('Company: Stripe');
        expect(prompt).toContain('earliestStartDate: 2027-06-01');
        for (const eeoValue of ['Female', 'Asian', 'protected veteran', 'Martian']) {
            expect(prompt).not.toContain(eeoValue);
        }
    });

    it('still drafts when there is no resume or job on file', async () => {
        const { d, complete } = deps({ loadResumeText: vi.fn(async () => { throw new Error('No base resume'); }), job: null });
        expect(await answerQuestion({ question: 'What is your favorite language?' }, d)).toMatchObject({ source: 'llm' });
        const prompt = complete.mock.calls[0][0].map(m => m.content).join('\n');
        expect(prompt).toContain('(no resume on file)');
        expect(prompt).toContain('(job description not available)');
    });
});

describe('parseDraft', () => {
    it('returns null with needs-input when the model says it lacks the facts', () => {
        expect(parseDraft('{"answer": "", "needsInput": true}', { question: 'q' }))
            .toEqual({ source: 'llm', answer: null, reason: 'needs-input' });
    });

    it('snaps an answer to the exact option text, or refuses if none fits', () => {
        const options = ['Yes', 'No', 'Prefer not to say'];
        expect(parseDraft('{"answer": "yes"}', { question: 'q', options })).toEqual({ source: 'llm', answer: 'Yes' });
        expect(parseDraft('{"answer": "Maybe later"}', { question: 'q', options }))
            .toEqual({ source: 'llm', answer: null, reason: 'no-valid-option' });
    });

    it('truncates to maxLength on a sentence or word boundary', () => {
        const long = 'I build reliable systems. I like payments infrastructure a great deal and want to learn more.';
        const out = parseDraft(JSON.stringify({ answer: long }), { question: 'q', maxLength: 40 });
        expect(out.answer).toBe('I build reliable systems.');
        expect(out.answer!.length).toBeLessThanOrEqual(40);
    });

    it('accepts a bare-text reply when the model ignores the JSON instruction', () => {
        expect(parseDraft('Because I love payments.', { question: 'q' })).toEqual({ source: 'llm', answer: 'Because I love payments.' });
    });
});
