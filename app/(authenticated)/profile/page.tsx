import { redirect } from 'next/navigation';
import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import ProfileForm from '@/components/ProfileForm';
import Document from '@/components/workbench/Document';

const SECTIONS = ['Contact Information', 'Location', 'Education', 'Experience', 'Work Authorization', 'Availability & Preferences', 'Voluntary Self-Identification'];

export default async function ProfilePage() {
    const session = await getSession();
    if (!session) redirect('/auth/login');
    const profile = await db.userProfile.findUnique({ where: { userId: session.userId } });

    return (
        <Document title="Profile" intro="AutoApply uses these answers to fill in applications. Changes save by themselves."
            outline={SECTIONS.map(s => ({ id: s.toLowerCase().replace(/[^a-z]+/g, '-'), label: s }))}>
            <ProfileForm profile={profile} />
        </Document>
    );
}
