import { describe, it, expect } from 'vitest';
import type { UserProfile } from '@prisma/client';
import { isPdfResume, toExtensionProfile } from './profile';
import { EEO_DECLINE } from '../profile/fields';

const PDF = Buffer.from('%PDF-1.7 fake').toString('base64');
const DOCX = Buffer.from('PK\u0003\u0004 fake docx').toString('base64');

describe('toExtensionProfile', () => {
    it('with no saved profile, returns null text fields and declining EEO fields', () => {
        const out = toExtensionProfile('me@example.com', null, null);
        expect(out.accountEmail).toBe('me@example.com');
        expect(out.profile.firstName).toBeNull();
        expect(out.profile.fullName).toBeNull();
        expect(out.profile.gender).toBe(EEO_DECLINE);
        expect(out.profile.disabilityStatus).toBe(EEO_DECLINE);
        expect(out.resume).toEqual({ available: false, filename: null, isPdf: false });
    });

    it('serializes a saved profile with a full name and date-only start date', () => {
        const profile = { firstName: 'Ann', lastName: 'Lee', gender: 'Female', earliestStartDate: new Date('2027-06-01T00:00:00Z') } as unknown as UserProfile;
        const out = toExtensionProfile('me@example.com', profile, { filename: 'resume.pdf', content: PDF });
        expect(out.profile.fullName).toBe('Ann Lee');
        expect(out.profile.earliestStartDate).toBe('2027-06-01');
        expect(out.profile.gender).toBe('Female');
        expect(out.resume).toEqual({ available: true, filename: 'resume.pdf', isPdf: true });
    });
});

describe('isPdfResume', () => {
    it('checks the file bytes, not the filename', () => {
        expect(isPdfResume({ content: PDF })).toBe(true);
        expect(isPdfResume({ content: DOCX })).toBe(false);
    });
});
