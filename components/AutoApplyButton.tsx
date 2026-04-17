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
            const res = await fetch(`/api/applications/${id}/auto-apply`, {
                method: 'POST',
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error || 'Auto-Apply failed');

            router.refresh();
            // Redirect to dashboard on success
            router.push('/dashboard');
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-2">
            <button
                onClick={handleAutoApply}
                disabled={loading}
                className="w-full py-4 bg-gradient-to-r from-primary-600 to-primary-500 hover:from-primary-700 hover:to-primary-600 text-white rounded-xl font-bold shadow-lg shadow-primary-500/20 transform active:scale-95 transition-all flex items-center justify-center gap-2 group"
            >
                {loading ? (
                    <>
                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                        Running Auto-Applier...
                    </>
                ) : (
                    <>
                        <span className="text-xl group-hover:animate-bounce">✨</span>
                        Run Auto-Applier Robot
                    </>
                )}
            </button>
            {error && (
                <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/10 p-3 rounded-lg border border-red-100 dark:border-red-900/30">
                    ⚠️ {error}
                </p>
            )}
        </div>
    );
}
