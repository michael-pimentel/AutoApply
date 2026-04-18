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
    const color = score >= 70 ? 'bg-green-500' : score >= 45 ? 'bg-[#e4a820]' : 'bg-red-500';
    const textColor = score >= 70 ? 'text-green-400' : score >= 45 ? 'text-[#e4a820]' : 'text-red-400';
    return (
        <div className="flex items-center gap-3 mb-4">
            <div className="flex-1 h-1.5 bg-[#1a1a1a] rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${score}%` }} />
            </div>
            <span className={`text-xs font-bold w-12 text-right tabular-nums ${textColor}`}>{score}/100</span>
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
            <button onClick={run} className="text-xs font-medium text-[#e4a820] hover:text-[#f0b830] transition-colors">
                Analyze with AI →
            </button>
        );
    }

    if (state === 'loading') {
        return (
            <div className="mt-4 flex items-center gap-2 text-xs text-zinc-500">
                <div className="w-3.5 h-3.5 border border-[#e4a820] border-t-transparent rounded-full animate-spin" />
                Analyzing resume against job description...
            </div>
        );
    }

    if (state === 'error') {
        return <p className="mt-4 text-xs text-red-400">{error}</p>;
    }

    if (!analysis) return null;

    return (
        <div className="mt-5 border-t border-[#1a1a1a] pt-5 space-y-5">
            <div>
                <p className="label mb-2">Fit Score</p>
                <ScoreBar score={analysis.fitScore} />
                <p className="text-sm text-zinc-400 leading-relaxed">{analysis.summary}</p>
            </div>

            {analysis.strengths.length > 0 && (
                <div>
                    <p className="label mb-2">Strengths</p>
                    <ul className="space-y-1.5">
                        {analysis.strengths.map((s, i) => (
                            <li key={i} className="flex items-start gap-2 text-sm text-zinc-400">
                                <span className="text-green-500 mt-0.5 shrink-0 text-xs font-bold">+</span>
                                {s}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {analysis.improvements.length > 0 && (
                <div>
                    <p className="label mb-2">Suggested Improvements</p>
                    <ul className="space-y-3">
                        {analysis.improvements.map((imp, i) => (
                            <li key={i} className="text-sm">
                                <div className="flex items-center gap-1.5 mb-0.5">
                                    <span className="text-[#e4a820] text-xs font-bold shrink-0">!</span>
                                    <span className="font-medium text-zinc-300">{imp.section}</span>
                                    <span className="text-zinc-600">—</span>
                                    <span className="text-zinc-500">{imp.issue}</span>
                                </div>
                                <p className="ml-4 text-zinc-600 text-xs italic">{imp.suggestion}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {analysis.missingKeywords.length > 0 && (
                <div>
                    <p className="label mb-2">Missing Keywords</p>
                    <div className="flex flex-wrap gap-1.5">
                        {analysis.missingKeywords.map(kw => (
                            <span key={kw} className="badge-red text-xs">{kw}</span>
                        ))}
                    </div>
                </div>
            )}

            <button onClick={() => { setState('idle'); setAnalysis(null); }} className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors">
                Close analysis
            </button>
        </div>
    );
}

export default function ApplicationsList({ initialApplications }: ApplicationsListProps) {
    const [applications, setApplications] = useState<Application[]>(initialApplications);
    const [pendingId, setPendingId] = useState<string | null>(null);

    const pending   = applications.filter(a => a.status === 'PENDING_APPROVAL' || a.status === 'DRAFT');
    const submitted = applications.filter(a => a.status === 'SUBMITTED');
    const rejected  = applications.filter(a => a.status === 'REJECTED' || a.status === 'FAILED');

    async function handleApprove(app: Application) {
        setPendingId(app.id);
        try {
            const res = await fetch(`/api/applications/${app.id}/approve`, { method: 'POST' });
            const data = await res.json();
            if (res.ok) {
                setApplications(prev =>
                    prev.map(a => a.id === app.id ? { ...a, status: 'SUBMITTED', submittedAt: new Date().toISOString() } : a)
                );
                if (data.applyUrl) window.open(data.applyUrl, '_blank', 'noopener,noreferrer');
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
                setApplications(prev => prev.map(a => a.id === id ? { ...a, status: 'REJECTED' } : a));
            }
        } finally {
            setPendingId(null);
        }
    }

    async function handleDelete(id: string) {
        setPendingId(id);
        try {
            const res = await fetch(`/api/applications/${id}/delete`, { method: 'DELETE' });
            if (res.ok) {
                setApplications(prev => prev.filter(a => a.id !== id));
            }
        } finally {
            setPendingId(null);
        }
    }

    return (
        <div className="space-y-10">

            {/* Pending Approval */}
            <section>
                <div className="flex items-center gap-3 mb-5">
                    <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-widest">Pending Approval</h2>
                    <span className="text-xs font-mono text-[#e4a820] bg-[#e4a820]/10 border border-[#e4a820]/20 px-2 py-0.5 rounded-full">
                        {pending.length}
                    </span>
                </div>

                {pending.length === 0 ? (
                    <p className="text-zinc-600 text-sm italic">No applications pending approval.</p>
                ) : (
                    <div className="space-y-3">
                        {pending.map(app => (
                            <div key={app.id} className="card border-l-2 border-l-[#e4a820]">
                                <div className="flex justify-between items-start gap-4">
                                    <div className="min-w-0">
                                        <h3 className="text-base font-semibold text-white truncate">{app.job.title}</h3>
                                        <p className="text-zinc-400 text-sm">{app.job.company}</p>
                                        {app.job.location && (
                                            <p className="text-zinc-600 text-xs mt-0.5">{app.job.location}</p>
                                        )}
                                        <div className="mt-2 flex items-center gap-4">
                                            <span className="text-xs text-zinc-500">
                                                {app.status === 'DRAFT' ? 'Resume tailored — ready to review' : 'Ready to submit'}
                                            </span>
                                            <a href={app.job.applyUrl} target="_blank" rel="noopener noreferrer"
                                                className="text-xs text-[#e4a820] hover:text-[#f0b830] transition-colors">
                                                View posting →
                                            </a>
                                        </div>
                                    </div>
                                    <div className="flex gap-2 shrink-0">
                                        <button
                                            onClick={() => handleReject(app.id)}
                                            disabled={pendingId === app.id}
                                            className="btn-ghost text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs px-3 py-1.5"
                                        >
                                            {pendingId === app.id ? '...' : 'Delete'}
                                        </button>
                                        <button
                                            onClick={() => handleApprove(app)}
                                            disabled={pendingId === app.id}
                                            className="btn-primary text-xs px-3 py-1.5"
                                        >
                                            {pendingId === app.id ? '...' : 'Approve & Submit'}
                                        </button>
                                    </div>
                                </div>
                                <div className="mt-4">
                                    <AnalysisPanel appId={app.id} />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* Submitted */}
            <section>
                <div className="flex items-center gap-3 mb-5">
                    <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-widest">Submitted</h2>
                    <span className="text-xs font-mono text-green-400 bg-green-500/10 border border-green-500/20 px-2 py-0.5 rounded-full">
                        {submitted.length}
                    </span>
                </div>
                {submitted.length === 0 ? (
                    <p className="text-zinc-600 text-sm italic">No submitted applications yet.</p>
                ) : (
                    <div className="space-y-2">
                        {submitted.map(app => (
                            <div key={app.id} className="card">
                                <div className="flex justify-between items-start gap-4">
                                    <div className="min-w-0">
                                        <h3 className="font-medium text-white text-sm">{app.job.title}</h3>
                                        <p className="text-zinc-500 text-xs mt-0.5">{app.job.company}</p>
                                        <a href={app.job.applyUrl} target="_blank" rel="noopener noreferrer"
                                            className="text-xs text-[#e4a820] hover:text-[#f0b830] transition-colors mt-1 inline-block">
                                            View posting →
                                        </a>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <span className="text-xs font-medium text-green-400">Submitted</span>
                                        <p className="text-zinc-600 text-xs mt-0.5">
                                            {app.submittedAt
                                                ? formatDistanceToNow(new Date(app.submittedAt), { addSuffix: true })
                                                : 'Just now'}
                                        </p>
                                    </div>
                                </div>
                                <div className="mt-4">
                                    <AnalysisPanel appId={app.id} />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* Not Working */}
            {rejected.length > 0 && (
                <section>
                    <div className="flex items-center gap-3 mb-5">
                        <h2 className="text-sm font-medium text-zinc-600 uppercase tracking-widest">Not Working</h2>
                        <span className="text-xs font-mono text-zinc-600 bg-[#111] border border-[#1a1a1a] px-2 py-0.5 rounded-full">
                            {rejected.length}
                        </span>
                    </div>
                    <div className="card divide-y divide-[#111111] p-0 overflow-hidden">
                        {rejected.map(app => (
                            <div key={app.id} className="px-5 py-4 flex justify-between items-center gap-4 opacity-50 hover:opacity-75 transition-opacity">
                                <div className="min-w-0">
                                    <h3 className="font-medium text-zinc-400 text-sm truncate">{app.job.title}</h3>
                                    <p className="text-xs text-zinc-600">{app.job.company}</p>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                    <span className="text-xs text-zinc-600">Not working</span>
                                    <button
                                        onClick={() => handleDelete(app.id)}
                                        disabled={pendingId === app.id}
                                        className="text-xs text-zinc-700 hover:text-red-400 transition-colors disabled:opacity-40"
                                        title="Remove"
                                    >
                                        {pendingId === app.id ? '...' : 'Remove'}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
