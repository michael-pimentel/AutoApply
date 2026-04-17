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
            location: 'San Francisco, CA (Remote)',
            applicationData: JSON.stringify({
                primaryRole: 'Senior Software Engineer (Full Stack)',
                topSkills: 'React, TypeScript, Node.js, PostgreSQL, AWS',
                experienceSummary: '5 years of experience building scalable web applications. Strong background in automated testing and CI/CD.',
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
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Professional Profile</h1>
                    <p className="text-gray-500 mt-1">These details will be used to auto-fill job applications.</p>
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
                <section className="card space-y-6">
                    <h2 className="text-xl font-bold border-b pb-2 mb-4">Contact Information</h2>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2 text-left">
                            <label className="text-sm font-medium">First Name</label>
                            <input name="firstName" defaultValue={profile?.firstName || ''} className="input-field" placeholder="John" />
                        </div>
                        <div className="space-y-2 text-left">
                            <label className="text-sm font-medium">Last Name</label>
                            <input name="lastName" defaultValue={profile?.lastName || ''} className="input-field" placeholder="Doe" />
                        </div>
                    </div>

                    <div className="space-y-2 text-left">
                        <label className="text-sm font-medium">Email for Applications</label>
                        <input name="email" type="email" defaultValue={profile?.email || ''} className="input-field" placeholder="john.doe@example.com" />
                    </div>

                    <div className="space-y-2 text-left">
                        <label className="text-sm font-medium">Phone Number</label>
                        <input name="phone" defaultValue={profile?.phone || ''} className="input-field" placeholder="+1 (234) 567-8901" />
                    </div>

                    <div className="space-y-2 text-left">
                        <label className="text-sm font-medium">LinkedIn Profile URL</label>
                        <input name="linkedin" defaultValue={profile?.linkedin || ''} className="input-field" placeholder="linkedin.com/in/username" />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2 text-left">
                            <label className="text-sm font-medium">Portfolio/Website</label>
                            <input name="portfolio" defaultValue={profile?.portfolio || ''} className="input-field" placeholder="portfolio.me" />
                        </div>
                        <div className="space-y-2 text-left">
                            <label className="text-sm font-medium">GitHub</label>
                            <input name="github" defaultValue={profile?.github || ''} className="input-field" placeholder="github.com/username" />
                        </div>
                    </div>

                    <div className="space-y-2 text-left">
                        <label className="text-sm font-medium">Current Location</label>
                        <input name="location" defaultValue={profile?.location || ''} className="input-field" placeholder="New York, NY" />
                    </div>
                </section>

                <section className="card space-y-6 bg-primary-50/30 dark:bg-primary-900/10 border-primary-100 dark:border-primary-900/30">
                    <h2 className="text-xl font-bold border-b border-primary-100 dark:border-primary-800 pb-2 mb-4">Personal Application Data</h2>
                    <p className="text-xs text-gray-500">This "Global Application" data provides the robot with answers to common job requirements.</p>

                    <div className="space-y-2 text-left">
                        <label className="text-sm font-medium">Primary Role Title</label>
                        <input name="primaryRole" defaultValue={appData.primaryRole || ''} className="input-field" placeholder="e.g. Software Engineer Intern" />
                    </div>

                    <div className="space-y-2 text-left">
                        <label className="text-sm font-medium">Top Skills (Comma separated)</label>
                        <input name="topSkills" defaultValue={appData.topSkills || ''} className="input-field" placeholder="React, TypeScript, Node.js, Python" />
                    </div>

                    <div className="space-y-2 text-left">
                        <label className="text-sm font-medium">Experience Summary</label>
                        <textarea
                            name="experienceSummary"
                            defaultValue={appData.experienceSummary || ''}
                            className="input-field min-h-[100px] py-2"
                            placeholder="Briefly describe your key experiences and achievements..."
                        />
                    </div>
                </section>

                <div className="pt-4">
                    <button type="submit" className="btn-primary w-full py-4 text-lg font-bold shadow-xl shadow-primary-500/20 transform active:scale-[0.98] transition-all">
                        Save Comprehensive Profile
                    </button>
                </div>
            </form>
        </div>
    );
}
