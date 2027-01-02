import { expect, it } from 'vitest';
import { canDraft, openQuestions, withoutContact } from './drafts';

it('offers written questions only', () => {
    for (const q of ['Why do you want to work at Acme?', 'Tell us about a project you are proud of', 'What excites you about this role? *']) expect(canDraft({ question: q }), q).toBe(true);
    for (const q of ['Will you require visa sponsorship?', 'Will you need sponsorship?', 'Describe your work authorization', 'What is your citizenship?', 'Have you ever worked here?', 'When can you start?', 'What is your gender?', 'Desired salary', 'I agree to the privacy policy', 'Have you been convicted of a felony?', 'Are you related to anyone who works here?', 'Do you need an accommodation?']) expect(canDraft({ question: q }), q).toBe(false);
    expect(canDraft({ question: 'Why us?', options: ['Yes', 'No'] })).toBe(false);
});
it('shows drafts already saved', () => expect(openQuestions({ needsInput: JSON.stringify([{ question: 'Why us? *' }, { question: 'Salary' }]), drafts: JSON.stringify([{ question: 'Why us?', answer: 'x' }]) })).toEqual([{ question: 'Why us? *', draft: 'x' }]));
it('leaves out contact details', () => expect(withoutContact('Ada ada@x.com (209) 555-0100 | 2023-2025 | 1,000,000 rows')).toBe('Ada [email] [phone] | 2023-2025 | 1,000,000 rows'));
