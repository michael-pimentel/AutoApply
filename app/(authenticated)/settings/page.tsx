import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import ApiTokenManager from '@/components/ApiTokenManager';
import { selectedProviderName } from '@/lib/llm/providers';
import Document from '@/components/workbench/Document';
import { isPdfResume } from '@/lib/ext/profile';

const SHORTCUTS = [
    ['Ctrl+K', 'Search jobs and commands'],
    ['Ctrl+1 to Ctrl+5', 'Switch between Jobs, Applications, Resumes, Profile and Settings'],
    ['Ctrl+Tab, Ctrl+W', 'Next tab, close tab'],
    ['Ctrl+B', 'Show or hide the sidebar'],
    ['Up, Down', 'Move through the job list'],
    ['Enter', 'Open the job and fill in its form'],
    ['Space', 'Check a job, to act on several at once'],
    ['S, H', 'Save it for later, or hide it'],
    ['/', 'Filter the list'],
];

export default async function SettingsPage() {
    const session = await getSession();
    if (!session) redirect('/auth/login');
    const extensionOn = process.env.EXTENSION_API_ENABLED === 'true';

    const [tokens, baseResume] = await Promise.all([
        db.apiToken.findMany({
            where: { userId: session.userId },
            select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true },
            orderBy: { createdAt: 'desc' },
        }),
        db.resume.findFirst({ where: { userId: session.userId, isBase: true }, select: { filename: true, content: true } }),
    ]);

    return (
        <Document title="Settings">
            <section className="card space-y-3">
                <h2 className="text-[15px] font-semibold text-white">Keyboard shortcuts</h2>
                <dl className="grid grid-cols-[140px_1fr] gap-y-1">
                    {SHORTCUTS.map(([keys, what]) => <div key={keys} className="contents"><dt className="text-white">{keys}</dt><dd className="text-wb-dim">{what}</dd></div>)}
                </dl>
            </section>

            <section className="card space-y-3">
                <h2 className="text-[15px] font-semibold text-white">Privacy</h2>
                <p className="text-wb-dim">
                    Your profile, resume and application history are stored on this computer, and the app can only be opened from it.
                    Your details leave it in two cases: when an application is filled in on the employer&apos;s site, and when the AI ({selectedProviderName()}) drafts
                    or checks answers, reviews your resume or writes a cover letter.
                </p>
            </section>

            {extensionOn && <section className="card space-y-5">
                <div className="">
                    <h2 className="text-[15px] font-semibold text-white">Extension API Tokens</h2>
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
            </section>}
        </Document>
    );
}
