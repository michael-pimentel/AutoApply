import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { seedDemoJob } from '@/lib/db/seed-demo';

export default async function ProfilePage() {
    const session = await getSession();
    if (!session) redirect('/auth/login');

    // @ts-ignore
    const profile = await db.userProfile.findUnique({
        where: { userId: session.userId }
    });

    async function updateProfile(formData: FormData) {
        'use server';
        const session = await getSession();
        if (!session) return;

        const data = {
            firstName: formData.get('firstName') as string,
            lastName: formData.get('lastName') as string,
            email: formData.get('email') as string,
            phone: formData.get('phone') as string,
            linkedin: formData.get('linkedin') as string,
            portfolio: formData.get('portfolio') as string,
            github: formData.get('github') as string,
            location: formData.get('location') as string,
            university: formData.get('university') as string,
            major: formData.get('major') as string,
            graduationMonth: formData.get('graduationMonth') as string,
            graduationYear: formData.get('graduationYear') as string,
            gpa: formData.get('gpa') as string,
            workAuthorization: formData.get('workAuthorization') as string,
            requireSponsorship: formData.get('requireSponsorship') as string,
            applicationData: JSON.stringify({
                primaryRole: formData.get('primaryRole'),
                topSkills: formData.get('topSkills'),
                experienceSummary: formData.get('experienceSummary'),
            }),
        };

        // @ts-ignore
        await db.userProfile.upsert({
            // @ts-ignore
            where: { userId: session.userId },
            // @ts-ignore
            create: { ...data, userId: session.userId },
            // @ts-ignore
            update: data,
        });

        revalidatePath('/profile');
    }

    async function seedFakeProfile() {
        'use server';
        const session = await getSession();
        if (!session) return;

        const fakeData = {
            firstName: 'Alex',
            lastName: 'Startup',
            email: 'alex.dev@example.com',
            phone: '+1 (555) 012-3456',
            linkedin: 'linkedin.com/in/alexstartup',
            portfolio: 'alexstartup.dev',
            github: 'github.com/alexstartup',
            location: 'San Francisco, CA',
            university: 'University of California, Berkeley',
            major: 'Computer Science',
            graduationMonth: 'May',
            graduationYear: '2027',
            gpa: '3.8',
            workAuthorization: 'US Citizen',
            requireSponsorship: 'No',
            applicationData: JSON.stringify({
                primaryRole: 'Software Engineer Intern',
                topSkills: 'React, TypeScript, Node.js, Python, PostgreSQL',
                experienceSummary: '2 years of experience building web apps. Strong background in full-stack development with React and Node.js.',
            }),
        };

        // @ts-ignore
        await db.userProfile.upsert({
            // @ts-ignore
            where: { userId: session.userId },
            // @ts-ignore
            create: { ...fakeData, userId: session.userId },
            // @ts-ignore
            update: fakeData,
        });

        revalidatePath('/profile');
    }

    const appData = profile?.applicationData ? JSON.parse(profile.applicationData) : {};

    return (
        <div className="max-w-2xl mx-auto space-y-8 pb-10">
            <div className="flex justify-between items-center text-left">
                <div>
                    <h1 className="text-3xl font-bold">Professional Profile</h1>
                    <p className="text-zinc-500 mt-1 text-sm">These details auto-fill your job applications.</p>
                </div>
                <div className="flex gap-4">
                    <form action={seedDemoJob}>
                        <button type="submit" className="text-sm text-green-500 hover:text-green-400 font-medium whitespace-nowrap transition-colors">
                            Seed Demo Job
                        </button>
                    </form>
                    <form action={seedFakeProfile}>
                        <button type="submit" className="text-sm text-[#e4a820] hover:text-[#f0b830] font-medium whitespace-nowrap transition-colors">
                            Seed Fake Profile
                        </button>
                    </form>
                </div>
            </div>

            <form action={updateProfile} className="space-y-6">

                {/* ── Contact Information ─────────────────────────────── */}
                <section className="card space-y-5">
                    <h2 className="text-base font-bold uppercase tracking-widest text-zinc-400 border-b border-[#1a1a1a] pb-3">Contact Information</h2>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5 text-left">
                            <label className="label">First Name</label>
                            <input name="firstName" defaultValue={profile?.firstName || ''} className="input-field" placeholder="John" />
                        </div>
                        <div className="space-y-1.5 text-left">
                            <label className="label">Last Name</label>
                            <input name="lastName" defaultValue={profile?.lastName || ''} className="input-field" placeholder="Doe" />
                        </div>
                    </div>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Email for Applications</label>
                        <input name="email" type="email" defaultValue={profile?.email || ''} className="input-field" placeholder="john.doe@example.com" />
                    </div>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Phone Number</label>
                        <input name="phone" defaultValue={profile?.phone || ''} className="input-field" placeholder="+1 (234) 567-8901" />
                    </div>

                    <div className="space-y-1.5 text-left">
                        <label className="label">LinkedIn Profile URL</label>
                        <input name="linkedin" defaultValue={profile?.linkedin || ''} className="input-field" placeholder="linkedin.com/in/username" />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5 text-left">
                            <label className="label">Portfolio / Website</label>
                            <input name="portfolio" defaultValue={profile?.portfolio || ''} className="input-field" placeholder="mysite.dev" />
                        </div>
                        <div className="space-y-1.5 text-left">
                            <label className="label">GitHub</label>
                            <input name="github" defaultValue={profile?.github || ''} className="input-field" placeholder="github.com/username" />
                        </div>
                    </div>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Current Location</label>
                        <input name="location" defaultValue={profile?.location || ''} className="input-field" placeholder="New York, NY" />
                    </div>
                </section>

                {/* ── Education ───────────────────────────────────────── */}
                <section className="card space-y-5">
                    <h2 className="text-base font-bold uppercase tracking-widest text-zinc-400 border-b border-[#1a1a1a] pb-3">Education</h2>

                    <div className="space-y-1.5 text-left">
                        <label className="label">University / School</label>
                        <input name="university" defaultValue={profile?.university || ''} className="input-field" placeholder="University of California, Berkeley" />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5 text-left">
                            <label className="label">Major / Field of Study</label>
                            <input name="major" defaultValue={profile?.major || ''} className="input-field" placeholder="Computer Science" />
                        </div>
                        <div className="space-y-1.5 text-left">
                            <label className="label">GPA (optional)</label>
                            <input name="gpa" defaultValue={profile?.gpa || ''} className="input-field" placeholder="3.8" />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5 text-left">
                            <label className="label">Graduation Month</label>
                            <select name="graduationMonth" defaultValue={profile?.graduationMonth || ''} className="input-field">
                                <option value="">Select month</option>
                                {['January','February','March','April','May','June','July','August','September','October','November','December'].map(m => (
                                    <option key={m} value={m}>{m}</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1.5 text-left">
                            <label className="label">Graduation Year</label>
                            <select name="graduationYear" defaultValue={profile?.graduationYear || ''} className="input-field">
                                <option value="">Select year</option>
                                {['2025','2026','2027','2028','2029'].map(y => (
                                    <option key={y} value={y}>{y}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </section>

                {/* ── Work Authorization ───────────────────────────────── */}
                <section className="card space-y-5">
                    <h2 className="text-base font-bold uppercase tracking-widest text-zinc-400 border-b border-[#1a1a1a] pb-3">Work Authorization</h2>
                    <p className="text-xs text-zinc-500">These answers are used for the legal compliance questions on most applications.</p>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Authorization Status</label>
                        <select name="workAuthorization" defaultValue={profile?.workAuthorization || ''} className="input-field">
                            <option value="">Select status</option>
                            <option value="US Citizen">US Citizen</option>
                            <option value="US Permanent Resident">US Permanent Resident (Green Card)</option>
                            <option value="OPT/CPT">OPT / CPT (F-1 Visa)</option>
                            <option value="H1B Sponsor Needed">H1B Sponsorship Needed</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Require Sponsorship Now or in the Future?</label>
                        <select name="requireSponsorship" defaultValue={profile?.requireSponsorship || ''} className="input-field">
                            <option value="">Select answer</option>
                            <option value="No">No</option>
                            <option value="Yes">Yes</option>
                        </select>
                    </div>
                </section>

                {/* ── Application Answers ──────────────────────────────── */}
                <section className="card space-y-5">
                    <h2 className="text-base font-bold uppercase tracking-widest text-zinc-400 border-b border-[#1a1a1a] pb-3">Application Answers</h2>
                    <p className="text-xs text-zinc-500">These are used to fill open-ended questions on application forms.</p>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Primary Role Title</label>
                        <input name="primaryRole" defaultValue={appData.primaryRole || ''} className="input-field" placeholder="e.g. Software Engineer Intern" />
                    </div>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Top Skills (comma separated)</label>
                        <input name="topSkills" defaultValue={appData.topSkills || ''} className="input-field" placeholder="React, TypeScript, Node.js, Python" />
                    </div>

                    <div className="space-y-1.5 text-left">
                        <label className="label">Experience Summary</label>
                        <textarea
                            name="experienceSummary"
                            defaultValue={appData.experienceSummary || ''}
                            className="input-field min-h-[100px] py-2"
                            placeholder="Briefly describe your key experiences and achievements..."
                        />
                    </div>
                </section>

                <div className="pt-2">
                    <button type="submit" className="btn-primary w-full py-4 text-base font-bold">
                        Save Profile
                    </button>
                </div>
            </form>
        </div>
    );
}
