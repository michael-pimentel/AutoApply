'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { UserProfile } from '@prisma/client';
import {
    DISABILITY_STATUS_OPTIONS,
    EEO_DECLINE,
    GENDER_OPTIONS,
    HISPANIC_LATINO_OPTIONS,
    MONTHS,
    RACE_OPTIONS,
    VETERAN_STATUS_OPTIONS,
    WORK_AUTHORIZATION_OPTIONS,
    WORK_MODE_OPTIONS,
    YES_NO_OPTIONS,
} from '@/lib/profile/fields';

import { loadProfileValues, saveProfile } from '@/app/(authenticated)/profile/actions';

const YEARS = ['2022', '2023', '2024', '2025', '2026', '2027', '2028', '2029', '2030'];

const AUTOSAVE_MS = 1000;

type Status = { kind: 'saved' | 'dirty' | 'saving' } | { kind: 'error'; message: string };

function readForm(form: HTMLFormElement): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [name, value] of new FormData(form)) if (typeof value === 'string') out[name] = value;
    return out;
}

/** What the server rendered, before any edit (including edits made while the page was loading). */
function readDefaults(form: HTMLFormElement, profile: UserProfile | null): Record<string, string> {
    const out = readForm(form);
    for (const el of Array.from(form.elements)) {
        if (el instanceof HTMLInputElement && el.name) out[el.name] = el.defaultValue;
        if (el instanceof HTMLSelectElement && el.name) {
            const stored = profile?.[el.name as ProfileKey] ?? '';
            if (Array.from(el.options).some(o => o.value === stored)) out[el.name] = stored;
        }
    }
    return out;
}

/**
 * Saves by itself shortly after each change, sending only the changed fields. Deliberately
 * not a `<form action>`: React resets those after submitting, which put every dropdown back
 * to its old value and made the next save overwrite the real answers with blanks.
 */
export default function ProfileForm({ profile: initial }: { profile: UserProfile | null }) {
    const [profile] = useState(initial);
    const [status, setStatus] = useState<Status>({ kind: 'saved' });
    const formRef = useRef<HTMLFormElement>(null);
    const saved = useRef<Record<string, string>>({});
    const current = useRef<Record<string, string>>({});
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const queue = useRef<Promise<void>>(Promise.resolve());

    const pending = useCallback(
        () => Object.fromEntries(Object.entries(current.current).filter(([k, v]) => v !== saved.current[k])),
        [],
    );

    // One save at a time, so an earlier one can't land after a later one.
    const save = useCallback(() => {
        clearTimeout(timer.current);
        queue.current = queue.current.then(async () => {
            const changes = pending();
            if (Object.keys(changes).length === 0) { setStatus({ kind: 'saved' }); return; }
            setStatus({ kind: 'saving' });
            try {
                const result = await saveProfile(changes);
                if (!result.ok) { setStatus({ kind: 'error', message: result.error }); return; }
                Object.assign(saved.current, changes);
                setStatus({ kind: Object.keys(pending()).length ? 'dirty' : 'saved' });
            } catch {
                setStatus({ kind: 'error', message: 'Couldn’t reach AutoApply. Check that it’s still open, then press Save again.' });
            }
        });
    }, [pending]);

    const changed = useCallback(() => {
        if (!formRef.current) return;
        current.current = readForm(formRef.current);
        clearTimeout(timer.current);
        if (Object.keys(pending()).length === 0) { setStatus({ kind: 'saved' }); return; }
        setStatus({ kind: 'dirty' });
        timer.current = setTimeout(save, AUTOSAVE_MS);
    }, [pending, save]);

    useEffect(() => {
        if (formRef.current) saved.current = readDefaults(formRef.current, profile);
        changed();
        let left = false;
        void loadProfileValues().then(latest => {
            const form = formRef.current;
            if (left || !form || !latest) return;
            const now = readForm(form);
            for (const [name, value] of Object.entries(latest)) {
                const el = form.elements.namedItem(name);
                // Fields you've already started changing are yours.
                if (value === now[name] || now[name] !== saved.current[name]) continue;
                if (el instanceof HTMLSelectElement && !Array.from(el.options).some(o => o.value === value)) continue;
                if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) { el.value = value; saved.current[name] = value; }
            }
            changed();
        }).catch(() => {});
        const warn = (e: BeforeUnloadEvent) => {
            if (Object.keys(pending()).length === 0) return;
            save();
            e.preventDefault();
        };
        window.addEventListener('beforeunload', warn);
        return () => {
            left = true;
            window.removeEventListener('beforeunload', warn);
            // Leaving for another page inside the app: save what's left right away.
            if (Object.keys(pending()).length) save();
        };
    }, [profile, changed, pending, save]);

    const startDate = profile?.earliestStartDate ? new Date(profile.earliestStartDate).toISOString().slice(0, 10) : '';

    return (
            <form ref={formRef} method="post" autoComplete="off" onChange={changed} onSubmit={e => { e.preventDefault(); changed(); save(); }} className="max-w-[640px]">

                <Section title="Contact Information">
                    <Row>
                        <Text profile={profile} name="firstName" label="First Name" placeholder="John" />
                        <Text profile={profile} name="lastName" label="Last Name" placeholder="Doe" />
                    </Row>
                    <Row>
                        <Text profile={profile} name="preferredName" label="Preferred First Name (optional)" placeholder="Johnny" />
                        <Text profile={profile} name="pronouns" label="Pronouns (optional)" placeholder="he/him" />
                    </Row>
                    <Text profile={profile} name="email" type="email" label="Email for Applications" placeholder="john.doe@example.com" />
                    <div className="grid grid-cols-3 gap-4">
                        <Text profile={profile} name="phoneCountryCode" label="Country Code" placeholder="+1" />
                        <div className="col-span-2">
                            <Text profile={profile} name="phone" label="Phone Number" placeholder="(234) 567-8901" />
                        </div>
                    </div>
                    <Text profile={profile} name="linkedin" label="LinkedIn Profile URL" placeholder="linkedin.com/in/username" />
                    <Row>
                        <Text profile={profile} name="github" label="GitHub" placeholder="github.com/username" />
                        <Text profile={profile} name="portfolio" label="Portfolio / Website" placeholder="mysite.dev" />
                    </Row>
                    <Row>
                        <Text profile={profile} name="twitterUrl" label="X / Twitter (optional)" placeholder="x.com/username" />
                        <Text profile={profile} name="otherUrl" label="Other Link (optional)" placeholder="devpost.com/username" />
                    </Row>
                </Section>

                <Section title="Location">
                    <Text profile={profile} name="location" label="Location (as you'd write it)" placeholder="San Jose, CA" />
                    <Row>
                        <Text profile={profile} name="city" label="City" placeholder="San Jose" />
                        <Text profile={profile} name="state" label="State" placeholder="CA" />
                    </Row>
                    <Row>
                        <Text profile={profile} name="country" label="Country" placeholder="United States" />
                        <Text profile={profile} name="postalCode" label="Postal Code" placeholder="95112" />
                    </Row>
                </Section>

                <Section title="Education">
                    <Text profile={profile} name="university" label="University / School" placeholder="University of California, Berkeley" />
                    <Row>
                        <Text profile={profile} name="degree" label="Degree" placeholder="Bachelor of Science" />
                        <Text profile={profile} name="major" label="Major / Field of Study" placeholder="Computer Science" />
                    </Row>
                    <Text profile={profile} name="gpa" label="GPA (optional)" placeholder="3.8" />
                    <Row>
                        <Select profile={profile} name="educationStartMonth" label="Start Month" options={MONTHS} empty="Select month" />
                        <Select profile={profile} name="educationStartYear" label="Start Year" options={YEARS} empty="Select year" />
                    </Row>
                    <Row>
                        <Select profile={profile} name="graduationMonth" label="Graduation Month" options={MONTHS} empty="Select month" />
                        <Select profile={profile} name="graduationYear" label="Graduation Year" options={YEARS} empty="Select year" />
                    </Row>
                </Section>

                <Section title="Experience" note="Used to fill open-ended questions and as context for AI-drafted answers.">
                    <Row>
                        <Text profile={profile} name="currentCompany" label="Current Company / School" placeholder="Acme Corp" />
                        <Text profile={profile} name="currentTitle" label="Current Title" placeholder="Software Engineering Intern" />
                    </Row>
                    <Row>
                        <Text profile={profile} name="primaryRole" label="Primary Role Title" placeholder="Software Engineer Intern" />
                        <Text profile={profile} name="yearsOfExperience" label="Years of Experience" placeholder="1" />
                    </Row>
                    <Text profile={profile} name="topSkills" label="Top Skills (comma separated)" placeholder="React, TypeScript, Node.js, Python" />
                    <div className="space-y-1.5 text-left">
                        <label className="label" htmlFor="experienceSummary">Experience Summary</label>
                        <textarea
                            id="experienceSummary"
                            name="experienceSummary"
                            defaultValue={profile?.experienceSummary ?? ''}
                            className="input-field min-h-[100px] py-2"
                            placeholder="Briefly describe your key experiences and achievements..."
                        />
                    </div>
                </Section>

                <Section title="Work Authorization" note="These answers are used for the legal compliance questions on most applications.">
                    <div className="space-y-1.5 text-left">
                        <label className="label" htmlFor="workAuthorization">Authorization Status</label>
                        <select id="workAuthorization" name="workAuthorization" defaultValue={profile?.workAuthorization ?? ''} className="input-field">
                            <option value="">Select status</option>
                            {WORK_AUTHORIZATION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                    </div>
                    <Row>
                        <Select profile={profile} name="requireSponsorship" label="Require Sponsorship Now or in the Future?" options={YES_NO_OPTIONS} empty="Select answer" />
                        <Select profile={profile} name="over18" label="18 or Older?" options={YES_NO_OPTIONS} empty="Select answer" />
                    </Row>
                    <Text profile={profile} name="securityClearance" label="Security Clearance (optional)" placeholder="None" />
                </Section>

                <Section title="Availability & Preferences">
                    <Row>
                        <div className="space-y-1.5 text-left">
                            <label className="label" htmlFor="earliestStartDate">Earliest Start Date</label>
                            <input id="earliestStartDate" name="earliestStartDate" type="date" defaultValue={startDate} className="input-field" />
                        </div>
                        <Text profile={profile} name="internshipTerm" label="Internship Term" placeholder="Summer 2027" />
                    </Row>
                    <Row>
                        <Select profile={profile} name="willingToRelocate" label="Willing to Relocate?" options={YES_NO_OPTIONS} empty="Select answer" />
                        <Select profile={profile} name="workModePreference" label="Work Mode" options={WORK_MODE_OPTIONS} empty="Select preference" />
                    </Row>
                    <Row>
                        <Text profile={profile} name="desiredSalary" label="Desired Pay" placeholder="$45/hr" />
                        <Text profile={profile} name="referralSource" label="How You Usually Hear About Jobs" placeholder="Company website" />
                    </Row>
                </Section>

                <Section
                    title="Voluntary Self-Identification"
                    note={`Optional. These are only ever filled from exactly what you choose here, never generated by AI. Each defaults to "${EEO_DECLINE}".`}
                >
                    <Row>
                        <Select profile={profile} name="gender" label="Gender" options={GENDER_OPTIONS} />
                        <Select profile={profile} name="hispanicLatino" label="Hispanic or Latino?" options={HISPANIC_LATINO_OPTIONS} />
                    </Row>
                    <Select profile={profile} name="race" label="Race" options={RACE_OPTIONS} />
                    <Select profile={profile} name="veteranStatus" label="Veteran Status" options={VETERAN_STATUS_OPTIONS} />
                    <Select profile={profile} name="disabilityStatus" label="Disability Status" options={DISABILITY_STATUS_OPTIONS} />
                </Section>

                <div className="sticky bottom-0 z-10 flex items-center justify-between gap-4 border-t border-wb-line bg-wb-editor py-2">
                    <p role="status" aria-live="polite" className={`${status.kind === 'error' ? 'text-red-400' : status.kind === 'saved' ? 'text-emerald-400' : 'text-wb-dim'}`}>
                        {status.kind === 'saved' && 'All changes saved'}
                        {status.kind === 'dirty' && 'Unsaved changes…'}
                        {status.kind === 'saving' && 'Saving…'}
                        {status.kind === 'error' && `Not saved. ${status.message}`}
                    </p>
                    <button type="submit" className="btn-primary shrink-0">Save</button>
                </div>
            </form>
    );
}

type ProfileKey = Exclude<keyof UserProfile, 'id' | 'userId' | 'updatedAt' | 'earliestStartDate'>;

export const sectionId = (title: string) => title.toLowerCase().replace(/[^a-z]+/g, '-');

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
    return (
        <section id={sectionId(title)} className="card scroll-mt-2 space-y-3">
            <h2 className="text-[15px] font-semibold text-white">{title}</h2>
            {note && <p className="text-wb-dim">{note}</p>}
            {children}
        </section>
    );
}

function Row({ children }: { children: React.ReactNode }) {
    return <div className="grid grid-cols-2 gap-4">{children}</div>;
}

function Text({ profile, name, label, placeholder, type = 'text' }: {
    profile: UserProfile | null;
    name: ProfileKey;
    label: string;
    placeholder?: string;
    type?: string;
}) {
    return (
        <div className="space-y-1.5 text-left">
            <label className="label" htmlFor={name}>{label}</label>
            <input id={name} name={name} type={type} defaultValue={profile?.[name] ?? ''} className="input-field" placeholder={placeholder} />
        </div>
    );
}

/** With `empty`, the first option is a blank "not set"; without it (EEO fields) the stored value or first option is selected. */
function Select({ profile, name, label, options, empty }: {
    profile: UserProfile | null;
    name: ProfileKey;
    label: string;
    options: readonly string[];
    empty?: string;
}) {
    return (
        <div className="space-y-1.5 text-left">
            <label className="label" htmlFor={name}>{label}</label>
            <select id={name} name={name} defaultValue={profile?.[name] ?? (empty ? '' : options[0])} className="input-field">
                {empty && <option value="">{empty}</option>}
                {options.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
        </div>
    );
}
