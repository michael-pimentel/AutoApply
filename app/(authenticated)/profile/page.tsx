import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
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
    profileFromForm,
} from '@/lib/profile/fields';

const YEARS = ['2022', '2023', '2024', '2025', '2026', '2027', '2028', '2029', '2030'];

export default async function ProfilePage() {
    const session = await getSession();
    if (!session) redirect('/auth/login');

    const profile = await db.userProfile.findUnique({
        where: { userId: session.userId }
    });

    async function updateProfile(formData: FormData) {
        'use server';
        const session = await getSession();
        if (!session) return;

        const data = profileFromForm(formData);
        await db.userProfile.upsert({
            where: { userId: session.userId },
            create: { ...data, userId: session.userId },
            update: data,
        });

        revalidatePath('/profile');
    }

    async function seedFakeProfile() {
        'use server';
        const session = await getSession();
        if (!session) return;

        // Voluntary self-ID fields are deliberately left out -- they keep their
        // "Decline to self-identify" defaults.
        const fakeData = {
            firstName: 'Alex',
            lastName: 'Startup',
            email: 'alex.dev@example.com',
            phoneCountryCode: '+1',
            phone: '(555) 012-3456',
            linkedin: 'linkedin.com/in/alexstartup',
            portfolio: 'alexstartup.dev',
            github: 'github.com/alexstartup',
            location: 'San Francisco, CA',
            city: 'San Francisco',
            state: 'CA',
            country: 'United States',
            university: 'University of California, Berkeley',
            degree: 'Bachelor of Science',
            major: 'Computer Science',
            graduationMonth: 'May',
            graduationYear: '2027',
            gpa: '3.8',
            workAuthorization: 'US Citizen',
            requireSponsorship: 'No',
            over18: 'Yes',
            primaryRole: 'Software Engineer Intern',
            topSkills: 'React, TypeScript, Node.js, Python, PostgreSQL',
            experienceSummary: '2 years of experience building web apps. Strong background in full-stack development with React and Node.js.',
        };

        await db.userProfile.upsert({
            where: { userId: session.userId },
            create: { ...fakeData, userId: session.userId },
            update: fakeData,
        });

        revalidatePath('/profile');
    }

    const startDate = profile?.earliestStartDate ? profile.earliestStartDate.toISOString().slice(0, 10) : '';

    return (
        <div className="max-w-2xl mx-auto space-y-8 pb-10">
            <div className="flex justify-between items-center text-left">
                <div>
                    <h1 className="text-3xl font-bold">Professional Profile</h1>
                    <p className="text-zinc-500 mt-1 text-sm">Used for autofilling applications, cover letter generation, and job fit scoring.</p>
                </div>
                <div className="flex gap-4">
                    <form action={seedFakeProfile}>
                        <button type="submit" className="text-sm text-[#e4a820] hover:text-[#f0b830] font-medium whitespace-nowrap transition-colors">
                            Seed Fake Profile
                        </button>
                    </form>
                </div>
            </div>

            <form action={updateProfile} className="space-y-6">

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

                <div className="pt-2">
                    <button type="submit" className="btn-primary w-full py-4 text-base font-bold">
                        Save Profile
                    </button>
                </div>
            </form>
        </div>
    );
}

type ProfileKey = Exclude<keyof UserProfile, 'id' | 'userId' | 'updatedAt' | 'earliestStartDate'>;

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
    return (
        <section className="card space-y-5">
            <h2 className="text-base font-bold uppercase tracking-widest text-zinc-400 border-b border-[#1a1a1a] pb-3">{title}</h2>
            {note && <p className="text-xs text-zinc-500">{note}</p>}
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
