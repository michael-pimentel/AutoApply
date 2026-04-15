'use client';

import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import type { ResumeAnalysis } from '@/lib/llm/resume-analyzer';

interface Job {
    id: string;
    title: string;
    company: string;
    location: string;
    applyUrl: string;
}

interface Application {
    id: string;
    status: string;
    submittedAt: string | null;
    createdAt: string;
    job: Job;
}

interface ApplicationsListProps {
    initialApplications: Application[];
}

function ScoreBar({ score }: { score: number }) {
    const color = score >= 70 ? 'bg-green-500' : score >= 45 ? 'bg-yellow-500' : 'bg-red-500';
    const label = score >= 70 ? 'text-green-700' : score >= 45 ? 'text-yellow-700' : 'text-red-700';
    return (
        <div className="flex items-center gap-3 mb-4">
            <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${score}%` }} />
            </div>
            <span className={`text-sm font-bold w-12 text-right ${label}`}>{score}/100</span>
        </div>
    );
}

function AnalysisPanel({ appId }: { appId: string }) {
    const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
    const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
    const [error, setError] = useState('');

    async function run() {
        setState('loading');
        try {
            const res = await fetch(`/api/applications/${appId}/analyze`, { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Analysis failed');
            setAnalysis(data);
            setState('done');
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Unknown error');
            setState('error');
        }
    }

    if (state === 'idle') {
        return (
            <button
                onClick={run}
                className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
                Analyze with AI →
            </button>
        );
    }

    if (state === 'loading') {
        return (
            <div className="mt-4 flex items-center gap-2 text-sm text-gray-500">
                <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                Analyzing resume against job description…
            </div>
        );
    }

    if (state === 'error') {
        return (
            <p className="mt-4 text-sm text-red-500">{error}</p>
        );
    }

    if (!analysis) return null;

    return (
        <div className="mt-4 border-t border-gray-100 dark:border-gray-700 pt-4 space-y-4">
            {/* Score + summary */}
            <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Fit Score</p>
                <ScoreBar score={analysis.fitScore} />
                <p className="text-sm text-gray-700 dark:text-gray-300">{analysis.summary}</p>
            </div>

            {/* Strengths */}
            {analysis.strengths.length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">What looks good</p>
                    <ul className="space-y-1">
                        {analysis.strengths.map((s, i) => (
                            <li key={i} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                                <span className="text-green-500 mt-0.5 shrink-0">✓</span>
                                {s}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Improvements */}
            {analysis.improvements.length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Suggested improvements</p>
                    <ul className="space-y-3">
                        {analysis.improvements.map((imp, i) => (
                            <li key={i} className="text-sm">
                                <div className="flex items-center gap-1.5 mb-0.5">
                                    <span className="text-yellow-500">⚠</span>
                                    <span className="font-medium text-gray-800 dark:text-gray-200">{imp.section}</span>
                                    <span className="text-gray-400">—</span>
                                    <span className="text-gray-600 dark:text-gray-400">{imp.issue}</span>
                                </div>
                                <p className="ml-5 text-gray-500 dark:text-gray-400 italic">{imp.suggestion}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Missing keywords */}
            {analysis.missingKeywords.length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Missing keywords</p>
                    <div className="flex flex-wrap gap-1.5">
                        {analysis.missingKeywords.map(kw => (
                            <span
                                key={kw}
                                className="px-2 py-0.5 text-xs rounded-full bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border border-red-100 dark:border-red-800"
                            >
                                {kw}
                            </span>
                        ))}
                    </div>
                </div>
            )}

            <button onClick={() => { setState('idle'); setAnalysis(null); }} className="text-xs text-gray-400 hover:text-gray-600">
                Close analysis
            </button>
        </div>
    );
}

export default function ApplicationsList({ initialApplications }: ApplicationsListProps) {
    const [applications, setApplications] = useState<Application[]>(initialApplications);
    const [pendingId, setPendingId] = useState<string | null>(null);

    const pending = applications.filter(a => a.status === 'PENDING_APPROVAL' || a.status === 'DRAFT');
    const submitted = applications.filter(a => a.status === 'SUBMITTED');
    const rejected = applications.filter(a => a.status === 'REJECTED' || a.status === 'FAILED');

    async function handleApprove(app: Application) {
        setPendingId(app.id);
        try {
            const res = await fetch(`/api/applications/${app.id}/approve`, { method: 'POST' });
            const data = await res.json();
            if (res.ok) {
                setApplications(prev =>
                    prev.map(a => a.id === app.id ? { ...a, status: 'SUBMITTED', submittedAt: new Date().toISOString() } : a)
                );
                if (data.applyUrl) {
                    window.open(data.applyUrl, '_blank', 'noopener,noreferrer');
                }
            }
        } finally {
            setPendingId(null);
        }
    }

    async function handleReject(id: string) {
        setPendingId(id);
        try {
            const res = await fetch(`/api/applications/${id}/reject`, { method: 'POST' });
            if (res.ok) {
                setApplications(prev =>
                    prev.map(a => a.id === id ? { ...a, status: 'REJECTED' } : a)
                );
            }
        } finally {
            setPendingId(null);
        }
    }

    return (
        <div className="space-y-8">
            {/* Pending Approval */}
            <section>
                <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white flex items-center gap-2">
                    Pending Approval
                    <span className="text-sm font-normal text-gray-500 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full">
                        {pending.length}
                    </span>
                </h2>

                {pending.length === 0 ? (
                    <p className="text-gray-500 italic text-sm">No applications pending approval.</p>
                ) : (
                    <div className="grid gap-4">
                        {pending.map(app => (
                            <div key={app.id} className="card border-l-4 border-l-yellow-500">
                                <div className="flex justify-between items-start gap-4">
                                    <div className="min-w-0">
                                        <h3 className="text-lg font-bold text-gray-900 dark:text-white truncate">{app.job.title}</h3>
                                        <p className="text-gray-600 dark:text-gray-300">{app.job.company}</p>
                                        {app.job.location && (
                                            <p className="text-sm text-gray-400">{app.job.location}</p>
                                        )}
                                        <div className="mt-2 flex items-center gap-3 flex-wrap">
                                            <span className="text-sm text-gray-500">
                                                {app.status === 'DRAFT' ? 'Resume tailored — ready to review' : 'Ready to submit'}
                                            </span>
                                            <a
                                                href={app.job.applyUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-sm text-primary-600 hover:underline"
                                            >
                                                View job posting →
                                            </a>
                                        </div>
                                    </div>
                                    <div className="flex gap-2 shrink-0">
                                        <button
                                            onClick={() => handleReject(app.id)}
                                            disabled={pendingId === app.id}
                                            className="btn-secondary text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 disabled:opacity-50"
                                        >
                                            {pendingId === app.id ? '...' : 'Delete'}
                                        </button>
                                        <button
                                            onClick={() => handleApprove(app)}
                                            disabled={pendingId === app.id}
                                            className="btn-primary disabled:opacity-50"
                                        >
                                            {pendingId === app.id ? '...' : 'Approve & Submit'}
                                        </button>
                                    </div>
                                </div>
                                <AnalysisPanel appId={app.id} />
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* Submitted */}
            <section>
                <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white flex items-center gap-2">
                    Submitted
                    <span className="text-sm font-normal text-gray-500 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full">
                        {submitted.length}
                    </span>
                </h2>
                <div className="grid gap-3">
                    {submitted.length === 0 ? (
                        <div className="card text-gray-500 italic text-sm">No submitted applications yet.</div>
                    ) : (
                        submitted.map(app => (
                            <div key={app.id} className="card">
                                <div className="flex justify-between items-start gap-4">
                                    <div className="min-w-0">
                                        <h3 className="font-medium text-gray-900 dark:text-white">{app.job.title}</h3>
                                        <p className="text-sm text-gray-600 dark:text-gray-400">{app.job.company}</p>
                                        <a
                                            href={app.job.applyUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-xs text-primary-600 hover:underline mt-0.5 inline-block"
                                        >
                                            View posting →
                                        </a>
                                    </div>
                                    <div className="text-sm text-gray-500 shrink-0 ml-4 text-right">
                                        <div className="text-green-600 font-medium text-xs mb-1">Submitted</div>
                                        {app.submittedAt
                                            ? formatDistanceToNow(new Date(app.submittedAt), { addSuffix: true })
                                            : 'Just now'}
                                    </div>
                                </div>
                                <AnalysisPanel appId={app.id} />
                            </div>
                        ))
                    )}
                </div>
            </section>

            {/* Rejected / Failed */}
            {rejected.length > 0 && (
                <section>
                    <h2 className="text-xl font-semibold mb-4 text-gray-500 dark:text-gray-400 flex items-center gap-2">
                        Rejected
                        <span className="text-sm font-normal bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full">
                            {rejected.length}
                        </span>
                    </h2>
                    <div className="card divide-y divide-gray-100 dark:divide-gray-800 p-0 overflow-hidden opacity-60">
                        {rejected.map(app => (
                            <div key={app.id} className="p-4 sm:p-6 flex justify-between items-center">
                                <div>
                                    <h3 className="font-medium text-gray-700 dark:text-gray-300">{app.job.title}</h3>
                                    <p className="text-sm text-gray-500">{app.job.company}</p>
                                </div>
                                <span className="text-xs text-gray-400 ml-4 shrink-0">
                                    {app.status === 'FAILED' ? 'Failed' : 'Deleted'}
                                </span>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
