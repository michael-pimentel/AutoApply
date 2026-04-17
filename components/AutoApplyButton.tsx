'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AutoApplyButton({ id }: { id: string }) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const router = useRouter();

    const handleAutoApply = async () => {
        setLoading(true);
        setError('');
        try {
            const res = await fetch(`/api/applications/${id}/auto-apply`, { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Auto-Apply failed');
            router.refresh();
            router.push('/dashboard');
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Auto-Apply failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-3">
            <button
                onClick={handleAutoApply}
                disabled={loading}
                className="w-full py-3 bg-[#e4a820] hover:bg-[#f0b830] text-black rounded-lg font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
                {loading ? (
                    <>
                        <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                        Running Auto-Applier...
                    </>
                ) : (
                    'Run Auto-Applier'
                )}
            </button>
            {error && (
                <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 px-4 py-3 rounded-lg">
                    {error}
                </p>
            )}
        </div>
    );
}
