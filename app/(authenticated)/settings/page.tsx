import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import ApiTokenManager from '@/components/ApiTokenManager';

export default async function SettingsPage() {
    const session = await getSession();
    if (!session) redirect('/auth/login');

    const tokens = await db.apiToken.findMany({
        where: { userId: session.userId },
        select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true },
        orderBy: { createdAt: 'desc' },
    });

    return (
        <div className="max-w-2xl mx-auto space-y-8 pb-10">
            <div>
                <h1 className="text-3xl font-bold">Settings</h1>
            </div>

            <section className="card space-y-5">
                <div className="border-b border-[#1a1a1a] pb-3">
                    <h2 className="text-base font-bold uppercase tracking-widest text-zinc-400">Extension API Tokens</h2>
                    <p className="text-xs text-zinc-500 mt-2">
                        The AutoApply browser extension uses a token to read your profile and draft answers while you fill
                        out applications. It never submits anything. Revoke a token if a device is lost.
                    </p>
                </div>
                <ApiTokenManager
                    initialTokens={tokens.map(t => ({
                        ...t,
                        createdAt: t.createdAt.toISOString(),
                        lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
                        revokedAt: t.revokedAt?.toISOString() ?? null,
                    }))}
                />
            </section>
        </div>
    );
}
