'use client';

import { useState, useEffect } from 'react';
import { motion, PanInfo, useMotionValue, useTransform } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';

export interface Job {
    id: string;
    title: string;
    company: string;
    location: string;
    description: string;
    applyUrl: string;
    source: string;
    dateFound: Date | string;
    workplaceType?: string | null;   // 'Remote' | 'Hybrid' | 'OnSite'
    tags?: string[];                  // ['Frontend', 'ML/AI', ...]
    locationTier?: string;            // 'remote' | 'local' | 'instate' | 'national'
    // Relevance scoring (returned by /api/jobs)
    relevanceScore?: number;
    matchedSkills?: string[];
    otherSkills?: string[];
}

interface JobCardProps {
    job: Job;
    onSwipe: (direction: 'left' | 'right') => void;
    active: boolean;
}

const SOURCE_COLORS: Record<string, string> = {
    simplify:   'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300',
    greenhouse: 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300',
    lever:      'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
    ashby:      'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
};

const WORKPLACE_STYLES: Record<string, string> = {
    Remote: 'bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300',
    Hybrid: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300',
    OnSite: 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300',
};

const WORKPLACE_LABELS: Record<string, string> = {
    Remote: 'Remote',
    Hybrid: 'Hybrid',
    OnSite: 'On-Site',
};

const SCORE_STYLES: Record<string, { badge: string; bar: string }> = {
    green:  { badge: 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300 border-green-200 dark:border-green-700', bar: 'bg-green-500' },
    amber:  { badge: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border-amber-200 dark:border-amber-700',   bar: 'bg-amber-400' },
    orange: { badge: 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300 border-orange-200 dark:border-orange-700', bar: 'bg-orange-400' },
    gray:   { badge: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-700',          bar: 'bg-gray-400' },
};

function scoreColor(score: number): string {
    if (score >= 75) return 'green';
    if (score >= 55) return 'amber';
    if (score >= 35) return 'orange';
    return 'gray';
}

function scoreLabel(score: number): string {
    if (score >= 75) return 'Strong Match';
    if (score >= 55) return 'Good Match';
    if (score >= 35) return 'Fair Match';
    return 'Low Match';
}

const IS_HTML = (s: string) => /<[a-z][\s\S]*>/i.test(s);
const IS_PLACEHOLDER = (s: string) => s.length < 300 || s.includes('Apply via the job posting link');

export default function JobCard({ job, onSwipe, active }: JobCardProps) {
    const x = useMotionValue(0);
    const yesOpacity = useTransform(x, [0, 100], [0, 1]);
    const noOpacity  = useTransform(x, [0, -100], [0, 1]);

    const [liveDesc, setLiveDesc] = useState(job.description);
    const [enriching, setEnriching] = useState(false);

    const handleDragEnd = (_: unknown, info: PanInfo) => {
        if (info.offset.x > 100) onSwipe('right');
        else if (info.offset.x < -100) onSwipe('left');
    };

    useEffect(() => {
        if (!active || !IS_PLACEHOLDER(liveDesc) || enriching) return;
        let cancelled = false;
        setEnriching(true);
        fetch(`/api/jobs/${job.id}/enrich`, { method: 'POST' })
            .then(r => r.json())
            .then(data => { if (!cancelled && data.description) setLiveDesc(data.description); })
            .catch(() => {})
            .finally(() => { if (!cancelled) setEnriching(false); });
        return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active]);

    const isHtml = IS_HTML(liveDesc);
    const isPlaceholder = IS_PLACEHOLDER(liveDesc);
    const sourceColor = SOURCE_COLORS[job.source] ?? 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
    const workplaceStyle = job.workplaceType ? WORKPLACE_STYLES[job.workplaceType] : null;

    const score = job.relevanceScore;
    const matchedSkills = job.matchedSkills ?? [];
    const otherSkills = job.otherSkills ?? [];
    const color = score !== undefined ? scoreColor(score) : null;
    const styles = color ? SCORE_STYLES[color] : null;

    return (
        <motion.div
            className={`absolute inset-0 w-full bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-200 dark:border-gray-700 flex flex-col ${active ? 'pointer-events-auto cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
            style={{ touchAction: 'pan-y', x }}
            drag={active ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={handleDragEnd}
            initial={{ zIndex: 0, scale: 0.95, opacity: 0 }}
            animate={active ? { zIndex: 50, scale: 1, opacity: 1 } : { zIndex: 0, scale: 0.97, opacity: 0.6 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        >
            {/* ── Header ── */}
            <div className="px-6 pt-6 pb-3 flex-shrink-0">
                <div className="flex justify-between items-start gap-3">
                    <div className="min-w-0">
                        <h2 className="text-2xl font-bold text-gray-900 dark:text-white leading-tight line-clamp-2">
                            {job.title}
                        </h2>
                        <div className="mt-1 text-base font-semibold text-primary-600 dark:text-primary-400">
                            {job.company}
                        </div>
                    </div>
                    <div className="flex flex-col items-end shrink-0 pt-0.5 gap-1">
                        {/* Match score badge */}
                        {score !== undefined && styles && (
                            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${styles.badge}`}>
                                <div className="w-14 h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                                    <div className={`h-full rounded-full transition-all ${styles.bar}`} style={{ width: `${score}%` }} />
                                </div>
                                <span>{scoreLabel(score)}</span>
                            </div>
                        )}
                        <div className="text-xs text-gray-500 dark:text-gray-400 text-right">
                            <span className="font-medium">{job.location}</span>
                            <br />
                            <span className="mt-0.5">{formatDistanceToNow(new Date(job.dateFound), { addSuffix: true })}</span>
                        </div>
                    </div>
                </div>

                {/* Tags row */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className={`px-2.5 py-0.5 text-xs font-medium rounded-full ${sourceColor}`}>
                        {job.source}
                    </span>
                    {workplaceStyle && (
                        <span className={`px-2.5 py-0.5 text-xs font-medium rounded-full ${workplaceStyle}`}>
                            {WORKPLACE_LABELS[job.workplaceType!]}
                        </span>
                    )}
                    {(job.tags ?? []).map(tag => (
                        <span key={tag} className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
                            {tag}
                        </span>
                    ))}
                    <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-yellow-50 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300">
                        Summer 2026
                    </span>
                    <a
                        href={job.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-primary-50 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                    >
                        View Posting ↗
                    </a>
                </div>

                {/* Your matched skills (from profile) */}
                {matchedSkills.length > 0 && (
                    <div className="mt-3">
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Your Skills</p>
                        <div className="flex flex-wrap gap-1">
                            {matchedSkills.map(skill => (
                                <span key={skill} className="px-2 py-0.5 text-xs rounded bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800 font-medium">
                                    {skill}
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                {/* Other tech skills in the job */}
                {otherSkills.length > 0 && (
                    <div className="mt-2">
                        {matchedSkills.length > 0 && (
                            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Also Mentioned</p>
                        )}
                        {matchedSkills.length === 0 && (
                            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Skills Mentioned</p>
                        )}
                        <div className="flex flex-wrap gap-1">
                            {otherSkills.map(skill => (
                                <span key={skill} className="px-2 py-0.5 text-xs rounded bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800">
                                    {skill}
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                <div className="mt-3 border-t border-gray-100 dark:border-gray-700" />
            </div>

            {/* ── Scrollable description ── */}
            <div className="px-6 py-2 overflow-y-auto flex-1 min-h-0 text-sm text-gray-600 dark:text-gray-300">
                {enriching && isPlaceholder ? (
                    <div className="flex items-center gap-3 mt-8 justify-center text-gray-400">
                        <div className="w-4 h-4 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
                        Loading description…
                    </div>
                ) : isHtml ? (
                    <div
                        className="job-desc"
                        dangerouslySetInnerHTML={{ __html: liveDesc }}
                    />
                ) : (
                    <p className="whitespace-pre-wrap leading-relaxed">
                        {liveDesc}
                    </p>
                )}
            </div>

            {/* ── Footer ── */}
            {active && (
                <div className="px-6 py-3 flex-shrink-0 border-t border-gray-100 dark:border-gray-700 flex justify-between items-center text-xs text-gray-400">
                    <div className="flex items-center gap-1.5">
                        <kbd className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 rounded border border-gray-200 dark:border-gray-600 font-mono">←</kbd>
                        <span>Skip</span>
                    </div>
                    <span className="text-gray-300 dark:text-gray-600">drag or use keys</span>
                    <div className="flex items-center gap-1.5">
                        <span>Apply</span>
                        <kbd className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 rounded border border-gray-200 dark:border-gray-600 font-mono">→</kbd>
                    </div>
                </div>
            )}

            {/* ── Swipe indicators ── */}
            {active && (
                <>
                    <motion.div className="absolute top-6 right-6 text-5xl font-black text-green-500 border-4 border-green-500 rounded-xl px-3 py-1 -rotate-12 select-none" style={{ opacity: yesOpacity }}>
                        YES
                    </motion.div>
                    <motion.div className="absolute top-6 left-6 text-5xl font-black text-red-500 border-4 border-red-500 rounded-xl px-3 py-1 rotate-12 select-none" style={{ opacity: noOpacity }}>
                        SKIP
                    </motion.div>
                </>
            )}
        </motion.div>
    );
}
