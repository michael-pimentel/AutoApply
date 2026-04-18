import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import NavBar from '@/components/NavBar';

export default async function AuthenticatedLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await getSession();

    if (!session) {
        redirect('/auth/login');
    }

    return (
        <div className="min-h-screen bg-black text-white">
            <NavBar email={session.email} />
            {/* pt-14 = top nav, pb-20 md:pb-12 = bottom tab bar on mobile */}
            <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-20 md:pb-12">
                {children}
            </main>
        </div>
    );
}
