'use client';

import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState, useRef, useEffect } from 'react';

// ── Icons ─────────────────────────────────────────────────────────────────────
function IconDashboard({ className }: { className?: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
    );
}
function IconJobs({ className }: { className?: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <rect x="2" y="7" width="20" height="14" rx="2" />
            <path strokeLinecap="round" d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
            <line x1="12" y1="12" x2="12" y2="16" strokeLinecap="round" />
            <line x1="8" y1="14" x2="16" y2="14" strokeLinecap="round" />
        </svg>
    );
}
function IconResumes({ className }: { className?: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <path strokeLinecap="round" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline strokeLinecap="round" strokeLinejoin="round" points="14 2 14 8 20 8" />
            <line x1="8" y1="13" x2="16" y2="13" strokeLinecap="round" />
            <line x1="8" y1="17" x2="13" y2="17" strokeLinecap="round" />
        </svg>
    );
}
function IconApplications({ className }: { className?: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4" />
        </svg>
    );
}
function IconAutopilot({ className }: { className?: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
        </svg>
    );
}
function IconProfile({ className }: { className?: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
            <circle cx="12" cy="8" r="4" />
            <path strokeLinecap="round" d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
        </svg>
    );
}
function IconChevron({ className }: { className?: string }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
    );
}

// ── Nav config ────────────────────────────────────────────────────────────────
const NAV_ITEMS = [
    { href: '/dashboard',    label: 'Dashboard',    Icon: IconDashboard },
    { href: '/jobs',         label: 'Jobs',         Icon: IconJobs },
    { href: '/resumes',      label: 'Resumes',      Icon: IconResumes },
    { href: '/applications', label: 'Applications', Icon: IconApplications },
    { href: '/autopilot',    label: 'Autopilot',    Icon: IconAutopilot },
    { href: '/profile',      label: 'Profile',      Icon: IconProfile },
];

// Bottom tab bar shows these 5 (dashboard accessible via logo)
const MOBILE_TABS = NAV_ITEMS.filter(n => n.href !== '/dashboard');

interface NavBarProps {
    email: string;
}

export default function NavBar({ email }: NavBarProps) {
    const pathname = usePathname();
    const router = useRouter();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    const initials = email.slice(0, 2).toUpperCase();

    // Close dropdown on outside click
    useEffect(() => {
        function handleClick(e: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    const handleLogout = async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        router.push('/');
        router.refresh();
    };

    const isActive = (href: string) =>
        href === '/dashboard' ? pathname === href : pathname.startsWith(href);

    return (
        <>
            {/* ── Top bar ── */}
            <nav className="fixed top-0 inset-x-0 z-40 h-14 border-b border-[#111] bg-black/90 backdrop-blur-xl">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between">
                    {/* Logo */}
                    <Link href="/dashboard" className="flex items-center gap-2 shrink-0 group">
                        <div className="w-7 h-7 bg-[#e4a820] rounded-md flex items-center justify-center shadow-sm group-hover:bg-[#f0b830] transition-colors">
                            <span className="text-black font-bold text-sm">A</span>
                        </div>
                        <span className="text-white font-semibold text-sm tracking-tight hidden sm:block">AutoApply</span>
                    </Link>

                    {/* Desktop nav links */}
                    <div className="hidden md:flex items-center gap-0.5">
                        {NAV_ITEMS.map(({ href, label, Icon }) => {
                            const active = isActive(href);
                            return (
                                <Link
                                    key={href}
                                    href={href}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                                        active
                                            ? 'bg-white/10 text-white'
                                            : 'text-zinc-400 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    <Icon className="w-4 h-4" />
                                    {label}
                                </Link>
                            );
                        })}
                    </div>

                    {/* User menu */}
                    <div className="relative" ref={menuRef}>
                        <button
                            onClick={() => setMenuOpen(v => !v)}
                            className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-lg hover:bg-white/5 transition-colors group"
                        >
                            <div className="w-7 h-7 rounded-full bg-[#e4a820]/20 border border-[#e4a820]/40 flex items-center justify-center">
                                <span className="text-[#e4a820] text-xs font-bold">{initials}</span>
                            </div>
                            <span className="hidden sm:block text-xs text-zinc-400 group-hover:text-white transition-colors max-w-[140px] truncate">
                                {email}
                            </span>
                            <IconChevron className={`w-3.5 h-3.5 text-zinc-600 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {/* Dropdown */}
                        {menuOpen && (
                            <div className="absolute right-0 top-full mt-2 w-52 bg-[#0a0a0a] border border-[#222] rounded-xl shadow-2xl overflow-hidden">
                                <div className="px-4 py-3 border-b border-[#1a1a1a]">
                                    <p className="text-xs text-zinc-500 truncate">Signed in as</p>
                                    <p className="text-sm text-white font-medium truncate mt-0.5">{email}</p>
                                </div>
                                <div className="p-1.5">
                                    <Link
                                        href="/profile"
                                        onClick={() => setMenuOpen(false)}
                                        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm text-zinc-300 hover:text-white hover:bg-white/5 transition-colors"
                                    >
                                        <IconProfile className="w-4 h-4" />
                                        Profile settings
                                    </Link>
                                    <button
                                        onClick={handleLogout}
                                        className="flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors mt-0.5"
                                    >
                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                                        </svg>
                                        Sign out
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </nav>

            {/* ── Mobile bottom tab bar ── */}
            <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#111] bg-black/95 backdrop-blur-xl">
                <div className="flex items-stretch h-16 max-w-md mx-auto">
                    {MOBILE_TABS.map(({ href, label, Icon }) => {
                        const active = isActive(href);
                        return (
                            <Link
                                key={href}
                                href={href}
                                className={`flex-1 flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                                    active ? 'text-[#e4a820]' : 'text-zinc-500 hover:text-zinc-300'
                                }`}
                            >
                                <Icon className={`w-5 h-5 transition-transform ${active ? 'scale-110' : ''}`} />
                                {label === 'Applications' ? 'Applied' : label}
                            </Link>
                        );
                    })}
                </div>
            </nav>
        </>
    );
}
