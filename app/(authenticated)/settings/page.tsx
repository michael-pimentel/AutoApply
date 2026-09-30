import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import ApiTokenManager from '@/components/ApiTokenManager';
import { isPdfResume } from '@/lib/ext/profile';

export default async function SettingsPage() {
    const session = await getSession();
    if (!session) redirect('/auth/login');

    const [tokens, baseResume] = await Promise.all([
        db.apiToken.findMany({
            where: { userId: session.userId },
            select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true },
            orderBy: { createdAt: 'desc' },
        }),
        db.resume.findFirst({ where: { userId: session.userId, isBase: true }, select: { filename: true, content: true } }),
    ]);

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
                {baseResume && isPdfResume(baseResume) ? (
                    <p className="text-xs text-zinc-500">Resume the extension will attach: <span className="text-zinc-300">{baseResume.filename}</span></p>
                ) : (
                    <p className="text-xs text-[#e4a820]">
                        The extension attaches your base resume, which must be a PDF. {baseResume ? `"${baseResume.filename}" is not a PDF.` : 'You have no base resume yet.'}{' '}
                        <Link href="/resumes" className="underline">Upload one on the Resumes page.</Link>
                    </p>
                )}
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
