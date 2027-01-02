// Shared definitions for UserProfile fields: the profile page form, the extension's
// /api/ext/profile payload, and the autofill guards all read from here.

/** The one default for every voluntary self-identification (EEO) field. */
export const EEO_DECLINE = 'Decline to self-identify';

export const GENDER_OPTIONS = [EEO_DECLINE, 'Male', 'Female', 'Non-binary'] as const;
export const HISPANIC_LATINO_OPTIONS = [EEO_DECLINE, 'Yes', 'No'] as const;
export const RACE_OPTIONS = [
    EEO_DECLINE,
    'American Indian or Alaska Native',
    'Asian',
    'Black or African American',
    'Native Hawaiian or Other Pacific Islander',
    'White',
    'Two or More Races',
] as const;
export const VETERAN_STATUS_OPTIONS = [
    EEO_DECLINE,
    'I am not a protected veteran',
    'I identify as one or more of the classifications of protected veteran',
] as const;
export const DISABILITY_STATUS_OPTIONS = [
    EEO_DECLINE,
    'No, I do not have a disability and have not had one in the past',
    'Yes, I have a disability, or have had one in the past',
] as const;

/**
 * EEO fields: filled on an application only from these stored values, and never
 * drafted by the LLM (see lib/ext/answer.ts). Each defaults to EEO_DECLINE.
 */
export const EEO_FIELDS = {
    gender: GENDER_OPTIONS,
    hispanicLatino: HISPANIC_LATINO_OPTIONS,
    race: RACE_OPTIONS,
    veteranStatus: VETERAN_STATUS_OPTIONS,
    disabilityStatus: DISABILITY_STATUS_OPTIONS,
} as const;
export type EeoField = keyof typeof EEO_FIELDS;

export const YES_NO_OPTIONS = ['Yes', 'No'] as const;
export const WORK_MODE_OPTIONS = ['Any', 'Remote', 'Hybrid', 'Onsite'] as const;
export const WORK_AUTHORIZATION_OPTIONS = [
    { value: 'US Citizen', label: 'US Citizen' },
    { value: 'US Permanent Resident', label: 'US Permanent Resident (Green Card)' },
    { value: 'OPT/CPT', label: 'OPT / CPT (F-1 Visa)' },
    { value: 'H1B Sponsor Needed', label: 'H1B Sponsorship Needed' },
    { value: 'Other', label: 'Other' },
] as const;
export const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
] as const;

/** Free-text (nullable) profile columns the form edits directly. */
export const TEXT_FIELDS = [
    'firstName', 'lastName', 'preferredName', 'pronouns', 'email', 'phoneCountryCode', 'phone',
    'linkedin', 'github', 'portfolio', 'twitterUrl', 'otherUrl',
    'location', 'city', 'state', 'country', 'postalCode',
    'university', 'degree', 'major', 'gpa',
    'educationStartMonth', 'educationStartYear', 'graduationMonth', 'graduationYear',
    'currentCompany', 'currentTitle', 'yearsOfExperience',
    'primaryRole', 'topSkills', 'experienceSummary',
    'workAuthorization', 'requireSponsorship', 'over18', 'securityClearance',
    'internshipTerm', 'willingToRelocate', 'workModePreference', 'desiredSalary', 'referralSource',
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export type ProfileInput =
    & Record<TextField, string | null>
    & Record<EeoField, string>
    & { earliestStartDate: Date | null };

interface FormLike {
    get(name: string): FormDataEntryValue | null;
}

function text(form: FormLike, name: string): string | null {
    const value = form.get(name);
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
}

/** "2027-06-01" (an <input type="date"> value) -> Date at UTC midnight, else null. */
function date(form: FormLike, name: string): Date | null {
    const value = text(form, name);
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** An EEO answer must be one of that field's options; anything else becomes EEO_DECLINE. */
function eeo(form: FormLike, field: EeoField): string {
    const value = text(form, field);
    const options: readonly string[] = EEO_FIELDS[field];
    return value && options.includes(value) ? value : EEO_DECLINE;
}

/** Profile form submission -> UserProfile column values. Blank text becomes null. */
export function profileFromForm(form: FormLike): ProfileInput {
    const out = {} as ProfileInput;
    for (const field of TEXT_FIELDS) out[field] = text(form, field);
    for (const field of Object.keys(EEO_FIELDS) as EeoField[]) out[field] = eeo(form, field);
    out.earliestStartDate = date(form, 'earliestStartDate');
    return out;
}

/** Just the submitted fields -> column values. Fields that weren't sent are left out, not blanked. */
export function profileFromChanges(changes: Record<string, unknown>): Partial<ProfileInput> {
    const sent = (name: string) => Object.hasOwn(changes, name) && typeof changes[name] === 'string';
    const all = profileFromForm({ get: name => (sent(name) ? (changes[name] as string) : null) });
    return Object.fromEntries(Object.entries(all).filter(([name]) => sent(name))) as Partial<ProfileInput>;
}
