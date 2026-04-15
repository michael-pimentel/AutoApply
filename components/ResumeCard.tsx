'use client';

import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import type { GeneralResumeAnalysis } from '@/lib/llm/resume-analyzer';

interface ResumeCardProps {
    id: string;
    filename: string;
    isBase: boolean;
    createdAt: string;
}

function ScoreRing({ score }: { score: number }) {
    const color = score >= 70 ? 'text-green-600' : score >= 45 ? 'text-yellow-600' : 'text-red-600';
    const bg = score >= 70 ? 'bg-green-50 dark:bg-green-900/20' : score >= 45 ? 'bg-yellow-50 dark:bg-yellow-900/20' : 'bg-red-50 dark:bg-red-900/20';
    return (
        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full ${bg}`}>
            <span className={`text-2xl font-bold ${color}`}>{score}</span>
            <span className={`text-sm ${color}`}>/100</span>
        </div>
    );
}

function GeneralAnalysisPanel({ resumeId }: { resumeId: string }) {
    const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
    const [analysis, setAnalysis] = useState<GeneralResumeAnalysis | null>(null);
    const [error, setError] = useState('');

    async function run() {
        setState('loading');
        try {
            const res = await fetch(`/api/resumes/${resumeId}/analyze`, { method: 'POST' });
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
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
            >
                Analyze with AI
            </button>
        );
    }

    if (state === 'loading') {
        return (
            <div className="flex items-center gap-3 py-2 text-sm text-gray-500">
                <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                Analyzing resume… this takes ~15 seconds
            </div>
        );
    }

    if (state === 'error') {
        return (
            <div className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-4 py-3">
                <strong>Error:</strong> {error}
                <button onClick={() => setState('idle')} className="ml-3 underline text-xs">Try again</button>
            </div>
        );
    }

    if (!analysis) return null;

    return (
        <div className="space-y-5 pt-2">
            {/* Overall score + summary */}
            <div className="flex items-start gap-4">
                <ScoreRing score={analysis.overallScore} />
                <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed flex-1">{analysis.summary}</p>
            </div>

            {/* Highlights */}
            {analysis.highlights?.length > 0 && (
                <div>
                    <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">What stands out</h4>
                    <ul className="space-y-1">
                        {analysis.highlights.map((h, i) => (
                            <li key={i} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                                <span className="text-green-500 mt-0.5 shrink-0">✓</span>
                                {h}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Section breakdown */}
            {analysis.sections?.length > 0 && (
                <div>
                    <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Section breakdown</h4>
                    <div className="space-y-3">
                        {analysis.sections.map((sec, i) => {
                            const barColor = sec.score >= 70 ? 'bg-green-500' : sec.score >= 45 ? 'bg-yellow-500' : 'bg-red-500';
                            return (
                                <div key={i}>
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{sec.name}</span>
                                        <span className="text-xs text-gray-400">{sec.score}/100</span>
                                    </div>
                                    <div className="h-1.5 bg-gray-100 dark:bg-gray-700 rounded-full mb-1">
                                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${sec.score}%` }} />
                                    </div>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">{sec.feedback}</p>
                                    {sec.suggestion && (
                                        <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-0.5 italic">{sec.suggestion}</p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Missing sections */}
            {analysis.missingSections?.length > 0 && (
                <div>
                    <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Missing sections</h4>
                    <div className="flex flex-wrap gap-1.5">
                        {analysis.missingSections.map(s => (
                            <span key={s} className="px-2 py-0.5 text-xs rounded-full bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-300 border border-orange-100 dark:border-orange-800">
                                {s}
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {/* Quick wins */}
            {analysis.quickWins?.length > 0 && (
                <div>
                    <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Quick wins</h4>
                    <ul className="space-y-1.5">
                        {analysis.quickWins.map((w, i) => (
                            <li key={i} className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
                                <span className="text-yellow-500 shrink-0 mt-0.5">→</span>
                                {w}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <button onClick={() => { setState('idle'); setAnalysis(null); }} className="text-xs text-gray-400 hover:text-gray-600">
                Close analysis
            </button>
        </div>
    );
}

export default function ResumeCard({ id, filename, isBase, createdAt }: ResumeCardProps) {
    const [showViewer, setShowViewer] = useState(false);
    const isPdf = filename.toLowerCase().endsWith('.pdf');

    return (
        <div className="card space-y-4">
            {/* Header row */}
            <div className="flex justify-between items-start gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="p-3 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0 text-xl">📄</div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-medium text-gray-900 dark:text-white truncate">{filename}</h3>
                            {isBase && (
                                <span className="px-2 py-0.5 text-xs bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 rounded-full shrink-0">
                                    Base Resume
                                </span>
                            )}
                        </div>
                        <p className="text-sm text-gray-500">
                            Uploaded {formatDistanceToNow(new Date(createdAt), { addSuffix: true })}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {isPdf && (
                        <button
                            onClick={() => setShowViewer(v => !v)}
                            className="px-3 py-1.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg hover:border-primary-500 hover:text-primary-600 transition-colors"
                        >
                            {showViewer ? 'Hide' : 'Preview'}
                        </button>
                    )}
                    <a
                        href={`/api/resumes/${id}`}
                        className="px-3 py-1.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg hover:border-primary-500 hover:text-primary-600 transition-colors"
                        download={filename}
                    >
                        Download
                    </a>
                </div>
            </div>

            {/* Inline PDF viewer */}
            {showViewer && isPdf && (
                <div className="rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
                    <iframe
                        src={`/api/resumes/${id}?inline=1`}
                        className="w-full"
                        style={{ height: '70vh' }}
                        title={filename}
                    />
                </div>
            )}

            {/* AI analysis */}
            <div className="border-t border-gray-100 dark:border-gray-800 pt-4">
                <GeneralAnalysisPanel resumeId={id} />
            </div>
        </div>
    );
}
