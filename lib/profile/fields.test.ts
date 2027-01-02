import { describe, it, expect } from 'vitest';
import { Prisma } from '@prisma/client';
import { EEO_DECLINE, EEO_FIELDS, TEXT_FIELDS, profileFromChanges, profileFromForm } from './fields';

function form(values: Record<string, string>) {
    return { get: (name: string) => (name in values ? values[name] : null) };
}

describe('profileFromForm', () => {
    it('trims text and stores blanks as null', () => {
        const out = profileFromForm(form({ firstName: '  Ann ', lastName: '', city: '   ' }));
        expect(out.firstName).toBe('Ann');
        expect(out.lastName).toBeNull();
        expect(out.city).toBeNull();
        expect(out.pronouns).toBeNull(); // absent from the form entirely
    });

    it('defaults every EEO field to "Decline to self-identify"', () => {
        const out = profileFromForm(form({}));
        for (const field of Object.keys(EEO_FIELDS)) {
            expect(out[field as keyof typeof EEO_FIELDS]).toBe(EEO_DECLINE);
        }
    });

    it('keeps a valid EEO choice and replaces anything off-list with decline', () => {
        const out = profileFromForm(form({ gender: 'Female', race: 'Martian', veteranStatus: '' }));
        expect(out.gender).toBe('Female');
        expect(out.race).toBe(EEO_DECLINE);
        expect(out.veteranStatus).toBe(EEO_DECLINE);
    });

    it('parses earliestStartDate from a date input and rejects junk', () => {
        expect(profileFromForm(form({ earliestStartDate: '2027-06-01' })).earliestStartDate?.toISOString())
            .toBe('2027-06-01T00:00:00.000Z');
        expect(profileFromForm(form({ earliestStartDate: 'next summer' })).earliestStartDate).toBeNull();
    });

    it('covers every editable UserProfile column (catches schema/form drift)', () => {
        const notEditable = ['id', 'userId', 'updatedAt'];
        const columns = Object.keys(Prisma.UserProfileScalarFieldEnum).filter(c => !notEditable.includes(c));
        const handled = [...TEXT_FIELDS, ...Object.keys(EEO_FIELDS), 'earliestStartDate'];
        expect(handled.sort()).toEqual(columns.sort());
    });
});

describe('profileFromChanges', () => {
    it('returns only what was sent, so untouched answers are never blanked', () => {
        expect(profileFromChanges({ over18: 'Yes', city: '' })).toEqual({ over18: 'Yes', city: null });
        expect(profileFromChanges({})).toEqual({});
    });
    it('ignores columns the form does not own', () => {
        expect(profileFromChanges({ userId: 'someone-else', id: 'x', gpa: 4 })).toEqual({});
    });
});
