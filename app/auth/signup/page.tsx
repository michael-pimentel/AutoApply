'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

const rules = [
    { label: '8+ characters', test: (p: string) => p.length >= 8 },
    { label: 'Uppercase letter', test: (p: string) => /[A-Z]/.test(p) },
    { label: 'Lowercase letter', test: (p: string) => /[a-z]/.test(p) },
    { label: 'Number', test: (p: string) => /[0-9]/.test(p) },
];

export default function SignupPage() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [passwordTouched, setPasswordTouched] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (password !== confirmPassword) {
            setError('Passwords do not match');
            return;
        }
        setLoading(true);
        try {
            const res = await fetch('/api/auth/signup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Something went wrong');
            router.push('/dashboard');
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Something went wrong');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-black flex items-center justify-center px-4">
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[300px] bg-[#e4a820]/4 rounded-full blur-[100px] pointer-events-none" />

            <div className="relative w-full max-w-sm">
                {/* Logo */}
                <div className="flex items-center justify-center gap-2 mb-10">
                    <div className="w-8 h-8 bg-[#e4a820] rounded-lg flex items-center justify-center">
                        <span className="text-black font-bold">A</span>
                    </div>
                    <span className="text-white font-semibold text-lg tracking-tight">AutoApply</span>
                </div>

                <div className="bg-[#0a0a0a] border border-[#1a1a1a] rounded-2xl p-8">
                    <h1 className="text-xl font-semibold text-white mb-1">Create your account</h1>
                    <p className="text-zinc-500 text-sm mb-8">Start automating your job search today</p>

                    {error && (
                        <div className="mb-6 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-5">
                        <div>
                            <label htmlFor="email" className="label">Email</label>
                            <input
                                id="email"
                                type="email"
                                autoComplete="email"
                                required
                                className="input"
                                placeholder="you@example.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>
                        <div>
                            <label htmlFor="password" className="label">Password</label>
                            <input
                                id="password"
                                type="password"
                                autoComplete="new-password"
                                required
                                className="input"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => { setPassword(e.target.value); setPasswordTouched(true); }}
                            />
                            {passwordTouched && (
                                <div className="mt-2 grid grid-cols-2 gap-1">
                                    {rules.map(({ label, test }) => {
                                        const met = test(password);
                                        return (
                                            <div key={label} className={`flex items-center gap-1.5 text-xs ${met ? 'text-green-400' : 'text-zinc-500'}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${met ? 'bg-green-400' : 'bg-zinc-600'}`} />
                                                {label}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                        <div>
                            <label htmlFor="confirm-password" className="label">Confirm Password</label>
                            <input
                                id="confirm-password"
                                type="password"
                                autoComplete="new-password"
                                required
                                className="input"
                                placeholder="••••••••"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary w-full py-2.5 mt-2"
                        >
                            {loading ? 'Creating account...' : 'Create account'}
                        </button>
                    </form>
                </div>

                <p className="text-center text-zinc-600 text-sm mt-6">
                    Already have an account?{' '}
                    <Link href="/auth/login" className="text-[#e4a820] hover:text-[#f0b830] transition-colors">
                        Sign in
                    </Link>
                </p>
            </div>
        </div>
    );
}
