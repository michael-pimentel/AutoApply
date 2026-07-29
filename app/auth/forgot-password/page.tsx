'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [sent, setSent] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Something went wrong');
            setSent(true);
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
                <div className="flex items-center justify-center gap-2 mb-10">
                    <div className="w-8 h-8 bg-[#e4a820] rounded-lg flex items-center justify-center">
                        <span className="text-black font-bold">A</span>
                    </div>
                    <span className="text-white font-semibold text-lg tracking-tight">AutoApply</span>
                </div>

                <div className="bg-[#0a0a0a] border border-[#1a1a1a] rounded-2xl p-8">
                    <h1 className="text-xl font-semibold text-white mb-1">Reset your password</h1>
                    <p className="text-zinc-500 text-sm mb-8">We&apos;ll email you a link to set a new one.</p>

                    {error && (
                        <div className="mb-6 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                            {error}
                        </div>
                    )}

                    {sent ? (
                        <div className="px-4 py-3 rounded-lg bg-green-500/10 border border-green-500/20 text-green-400 text-sm">
                            If that email is registered, a reset link has been sent. Check your inbox.
                        </div>
                    ) : (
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

                            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 mt-2">
                                {loading ? 'Sending...' : 'Send reset link'}
                            </button>
                        </form>
                    )}
                </div>

                <p className="text-center text-zinc-600 text-sm mt-6">
                    <Link href="/auth/login" className="text-[#e4a820] hover:text-[#f0b830] transition-colors">
                        Back to sign in
                    </Link>
                </p>
            </div>
        </div>
    );
}
