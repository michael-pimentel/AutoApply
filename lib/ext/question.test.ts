import { describe, it, expect } from 'vitest';
import { classifyQuestion, normalizeQuestion } from './question';

describe('normalizeQuestion', () => {
    it('maps cosmetic variants of a question to the same key', () => {
        const key = normalizeQuestion('Why do you want to work at Stripe?');
        expect(normalizeQuestion('Why do you want to work at Stripe? *')).toBe(key);
        expect(normalizeQuestion('  why do you want to   work at stripe  ')).toBe(key);
        expect(normalizeQuestion('Why do you want to work at Stripe? (required)')).toBe(key);
        expect(key).toBe('why do you want to work at stripe');
    });

    it('folds accents and apostrophes', () => {
        expect(normalizeQuestion("What’s your résumé link?")).toBe(normalizeQuestion("Whats your resume link"));
    });

    it('keeps genuinely different questions apart', () => {
        expect(normalizeQuestion('Why Stripe?')).not.toBe(normalizeQuestion('Why Ramp?'));
    });
});

describe('classifyQuestion', () => {
    it.each([
        ['Gender', 'gender'],
        ['Are you Hispanic/Latino?', 'hispanicLatino'],
        ['Please identify your race', 'race'],
        ['Veteran Status', 'veteranStatus'],
        ['Disability Status', 'disabilityStatus'],
        ['How would you describe your sexual orientation?', 'otherDemographic'],
    ])('treats "%s" as EEO (%s)', (question, field) => {
        expect(classifyQuestion(question)).toEqual({ kind: 'eeo', field });
    });

    it.each([
        ['I consent to the processing of my personal data', 'consent'],
        ['By checking this box I certify the above is true', 'consent'],
        ['I acknowledge the privacy notice', 'consent'],
        ['Do you require any accommodations for the interview?', 'accommodation'],
    ])('leaves "%s" to the user (%s)', (question, reason) => {
        expect(classifyQuestion(question)).toEqual({ kind: 'manual', reason });
    });

    it.each([
        'Why do you want to work here?',
        'Describe a race condition you debugged.',
        'What are your pronouns?',
        'Tell us about a project you are proud of.',
    ])('lets "%s" through to the bank / LLM', question => {
        expect(classifyQuestion(question)).toEqual({ kind: 'open' });
    });
});
