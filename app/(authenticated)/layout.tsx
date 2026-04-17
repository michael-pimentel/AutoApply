import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSession } from '@/lib/auth/session';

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
        <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
            <nav className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-40">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="flex justify-between h-16">
                        <div className="flex">
                            <div className="flex-shrink-0 flex items-center">
                                <Link href="/dashboard" className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                    <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center text-white text-sm">A</div>
                                    <span className="hidden sm:block">AutoApply</span>
                                </Link>
                            </div>
                            <div className="hidden sm:ml-6 sm:flex sm:space-x-8">
                                <NavLink href="/dashboard">Dashboard</NavLink>
                                <NavLink href="/jobs">Jobs</NavLink>
                                <NavLink href="/resumes">Resumes</NavLink>
                                <NavLink href="/applications">Applications</NavLink>
                                <NavLink href="/autopilot">Autopilot</NavLink>
                                <NavLink href="/profile">Profile</NavLink>
                            </div>
                        </div>
                        <div className="flex items-center gap-4">
                            <span className="text-sm text-gray-500 dark:text-gray-400 hidden sm:block">
                                {session.email}
                            </span>
                            <LogoutButton />
                        </div>
                    </div>
                </div>

                {/* Mobile Navigation */}
                <div className="sm:hidden border-t border-gray-200 dark:border-gray-700 overflow-x-auto">
                    <div className="flex space-x-4 px-4 py-2">
                        <MobileNavLink href="/dashboard">Dashboard</MobileNavLink>
                        <MobileNavLink href="/jobs">Jobs</MobileNavLink>
                        <MobileNavLink href="/resumes">Resumes</MobileNavLink>
                        <MobileNavLink href="/applications">Applications</MobileNavLink>
                        <MobileNavLink href="/autopilot">Bot</MobileNavLink>
                        <MobileNavLink href="/profile">Profile</MobileNavLink>
                    </div>
                </div>
            </nav>

            <main className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
                {children}
            </main>
        </div>
    );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <Link
            href={href}
            className="border-transparent text-gray-500 dark:text-gray-300 hover:border-gray-300 hover:text-gray-700 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors"
        >
            {children}
        </Link>
    );
}

function MobileNavLink({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <Link
            href={href}
            className="text-gray-500 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white whitespace-nowrap text-sm font-medium"
        >
            {children}
        </Link>
    );
}

// Client component for Logout to handle client-side navigation
import LogoutButton from './LogoutButton';
