import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import LogoutButton from './LogoutButton';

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
            {/* Top Nav */}
            <nav className="fixed top-0 inset-x-0 z-40 border-b border-[#111111] bg-black/90 backdrop-blur-xl">
                <div className="max-w-7xl mx-auto px-6">
                    <div className="flex items-center justify-between h-14">
                        <div className="flex items-center gap-8">
                            <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
                                <div className="w-6 h-6 bg-[#e4a820] rounded flex items-center justify-center">
                                    <span className="text-black font-bold text-xs">A</span>
                                </div>
                                <span className="text-white font-semibold text-sm tracking-tight hidden sm:block">AutoApply</span>
                            </Link>
                            <div className="hidden md:flex items-center gap-1">
                                <NavLink href="/dashboard">Dashboard</NavLink>
                                <NavLink href="/triage">Triage</NavLink>
                                <NavLink href="/resumes">Resumes</NavLink>
                                <NavLink href="/applications">Applications</NavLink>
                                <NavLink href="/profile">Profile</NavLink>
                                <NavLink href="/settings">Settings</NavLink>
                            </div>
                        </div>
                        <div className="flex items-center gap-3">
                            <span className="text-zinc-600 text-xs hidden sm:block truncate max-w-[180px]">
                                {session.email}
                            </span>
                            <LogoutButton />
                        </div>
                    </div>
                </div>
                {/* Mobile nav */}
                <div className="md:hidden border-t border-[#111111] overflow-x-auto">
                    <div className="flex gap-1 px-4 py-2">
                        <MobileNavLink href="/dashboard">Dashboard</MobileNavLink>
                        <MobileNavLink href="/triage">Triage</MobileNavLink>
                        <MobileNavLink href="/resumes">Resumes</MobileNavLink>
                        <MobileNavLink href="/applications">Apps</MobileNavLink>
                        <MobileNavLink href="/profile">Profile</MobileNavLink>
                        <MobileNavLink href="/settings">Settings</MobileNavLink>
                    </div>
                </div>
            </nav>

            <main className="max-w-7xl mx-auto px-6 pt-20 pb-12">
                {children}
            </main>
        </div>
    );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <Link
            href={href}
            className="px-3 py-1.5 rounded-md text-sm text-zinc-400 hover:text-white hover:bg-[#111111] transition-all duration-150 font-medium"
        >
            {children}
        </Link>
    );
}

function MobileNavLink({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <Link
            href={href}
            className="px-3 py-1.5 rounded-md text-xs font-medium text-zinc-400 hover:text-white hover:bg-[#111111] transition-colors whitespace-nowrap"
        >
            {children}
        </Link>
    );
}
