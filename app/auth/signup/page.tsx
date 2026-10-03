import Link from 'next/link';
import { isSignupEnabled } from '@/lib/auth/owner';
import SignupForm from './SignupForm';

// Read SIGNUP_ENABLED per request, not once at build time.
export const dynamic = 'force-dynamic';

export default function SignupPage() {
    if (isSignupEnabled()) return <SignupForm />;

    return (
        <div className="min-h-screen bg-black flex items-center justify-center px-4">
            <div className="relative w-full max-w-sm">
                <div className="bg-[#0a0a0a] border border-[#1a1a1a] rounded-2xl p-8 text-center">
                    <h1 className="text-xl font-semibold text-white mb-2">Sign-up is closed</h1>
                    <p className="text-zinc-500 text-sm mb-6">This is a private, single-user instance.</p>
                    <Link href="/auth/login" className="text-[#e4a820] hover:text-[#f0b830] text-sm transition-colors">
                        Sign in
                    </Link>
                </div>
            </div>
        </div>
    );
}
