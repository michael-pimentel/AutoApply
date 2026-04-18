'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import JobCard, { Job } from './JobCard';

interface JobReviewInterfaceProps {
    hasResume: boolean;
}

type FilterMode = 'top' | 'all';
type WorkplaceFilter = 'all' | 'Remote' | 'Hybrid' | 'OnSite';

const MIN_SCORE_FOR_TOP = 50;

// 0 = Remote only, 1 = Local, 2 = In-State, 3 = Anywhere (default)
const DISTANCE_LABELS = ['Remote Only', 'Local', 'In-State', 'Anywhere'];
const LOCATION_TIER_ORDER = ['remote', 'local', 'instate', 'national'];

const ALL_TAGS = [
    'Software Engineering', 'Frontend', 'Backend', 'Full Stack',
    'ML/AI', 'Data', 'Mobile', 'DevOps', 'Security', 'Systems', 'Gaming', 'Quant',
];

export default function JobReviewInterface({ hasResume }: JobReviewInterfaceProps) {
    const [allJobs, setAllJobs] = useState<Job[]>([]);
    const [filterMode, setFilterMode] = useState<FilterMode>('top');
    const [workplaceFilter, setWorkplaceFilter] = useState<WorkplaceFilter>('all');
    const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
    const [distanceLevel, setDistanceLevel] = useState(3); // 3 = Anywhere
    const [showFilters, setShowFilters] = useState(false);
    const [loading, setLoading] = useState(true);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [reviewedCount, setReviewedCount] = useState(0);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'warning' } | null>(null);

    useEffect(() => {
        fetchJobs();
    }, []);

    const fetchJobs = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/jobs?limit=50');
            const data = await res.json();
            setAllJobs(data.jobs || []);
            setCurrentIndex(0);
        } catch (error) {
            console.error('Failed to fetch jobs', error);
        } finally {
            setLoading(false);
        }
    };

    const toggleTag = (tag: string) => {
        setSelectedTags(prev => {
            const next = new Set(prev);
            if (next.has(tag)) next.delete(tag);
            else next.add(tag);
            return next;
        });
        setCurrentIndex(0);
    };

    // Compute a preference boost (0–100) for a job based on active prefs.
    // Matching jobs float to the top; non-matching jobs still appear after.
    const preferenceBoost = useCallback((job: Job): number => {
        let score = 0;
        const hasPrefs = workplaceFilter !== 'all' || selectedTags.size > 0 || distanceLevel < 3;
        if (!hasPrefs) return 0;

        if (workplaceFilter !== 'all') {
            score += job.workplaceType === workplaceFilter ? 40 : 0;
        }

        if (selectedTags.size > 0) {
            const matches = (job.tags ?? []).filter(t => selectedTags.has(t)).length;
            score += Math.min(40, matches * 20);
        }

        if (distanceLevel < 3) {
            const tierIdx = LOCATION_TIER_ORDER.indexOf(job.locationTier ?? 'national');
            score += tierIdx !== -1 && tierIdx <= distanceLevel ? 20 : 0;
        }

        return score;
    }, [workplaceFilter, selectedTags, distanceLevel]);

    const jobs = useMemo(() => {
        let result = allJobs;

        // Best-match hard filter — only hides truly low-relevance jobs
        if (filterMode === 'top') {
            const filtered = result.filter(j => (j.relevanceScore ?? 50) >= MIN_SCORE_FOR_TOP);
            if (filtered.length > 0) result = filtered;
        }

        // Soft re-rank: preference-matching jobs rise to the top, nothing is hidden
        const hasPrefs = workplaceFilter !== 'all' || selectedTags.size > 0 || distanceLevel < 3;
        if (hasPrefs) {
            result = [...result].sort((a, b) => {
                const diff = preferenceBoost(b) - preferenceBoost(a);
                if (diff !== 0) return diff;
                return (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0);
            });
        }

        return result;
    }, [allJobs, filterMode, workplaceFilter, selectedTags, distanceLevel, preferenceBoost]);

    const showToast = (message: string, type: 'success' | 'warning') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 4000);
    };

    const handleSwipe = useCallback(async (direction: 'left' | 'right') => {
        const currentJob = jobs[currentIndex];
        if (!currentJob) return;

        if (direction === 'right' && !hasResume) {
            showToast('Upload a resume first to apply to jobs.', 'warning');
            return;
        }

        if (direction === 'right') {
            window.open(currentJob.applyUrl, '_blank', 'noopener,noreferrer');
        }

        setCurrentIndex(prev => prev + 1);
        setReviewedCount(prev => prev + 1);

        const decision = direction === 'right' ? 'YES' : 'NO';
        try {
            const res = await fetch(`/api/jobs/${currentJob.id}/review`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ decision }),
            });
            if (!res.ok && res.status === 401) {
                showToast('Session expired — please log in again', 'warning');
            } else if (direction === 'right') {
                showToast(`Saved to Applications — opening ${currentJob.company}`, 'success');
            }
        } catch (error) {
            console.error('Failed to submit review', error);
            if (direction === 'right') {
                showToast(`Opened ${currentJob.company} — could not save (check login)`, 'warning');
            }
        }
    }, [jobs, currentIndex, hasResume]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement).tagName;
            if (['INPUT', 'TEXTAREA', 'BUTTON', 'A'].includes(tag)) return;
            if (e.key === 'ArrowLeft') handleSwipe('left');
            else if (e.key === 'ArrowRight') handleSwipe('right');
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleSwipe]);

    if (loading) {
        return (
            <div className="flex justify-center items-center h-96">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600" />
            </div>
        );
    }

    const topCard = jobs[currentIndex];
    const nextCard = jobs[currentIndex + 1];
    const isDone = jobs.length === 0 || currentIndex >= jobs.length;

    const hiddenCount = filterMode === 'top'
        ? allJobs.filter(j => (j.relevanceScore ?? 50) < MIN_SCORE_FOR_TOP).length
        : 0;

    const activeFilterCount =
        (workplaceFilter !== 'all' ? 1 : 0) +
        selectedTags.size +
        (distanceLevel < 3 ? 1 : 0);

    if (isDone) {
        return (
            <div className="text-center py-20">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">All caught up!</h2>
                <p className="text-gray-500 mt-2">
                    You reviewed {reviewedCount} job{reviewedCount !== 1 ? 's' : ''} this session.
                </p>
                {filterMode === 'top' && hiddenCount > 0 && (
                    <p className="text-sm text-gray-400 mt-1">
                        {hiddenCount} lower-match job{hiddenCount !== 1 ? 's' : ''} hidden.{' '}
                        <button
                            onClick={() => { setFilterMode('all'); setCurrentIndex(0); }}
                            className="text-primary-600 dark:text-primary-400 underline hover:no-underline"
                        >
                            Show all jobs
                        </button>
                    </p>
                )}
                {activeFilterCount > 0 && (
                    <p className="text-sm text-gray-400 mt-1">
                        <button
                            onClick={() => {
                                setWorkplaceFilter('all');
                                setSelectedTags(new Set());
                                setDistanceLevel(3);
                                setCurrentIndex(0);
                            }}
                            className="text-primary-600 dark:text-primary-400 underline hover:no-underline"
                        >
                            Reset preferences
                        </button>
                        {' '}to reload without sorting.
                    </p>
                )}
                <div className="mt-6 flex gap-3 justify-center">
                    <Link href="/applications" className="btn-primary">
                        View Applications
                    </Link>
                    <button onClick={fetchJobs} className="btn-secondary">
                        Load more jobs
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4 w-full">
            {/* Resume warning */}
            {!hasResume && (
                <div className="w-full bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
                    <p className="text-sm text-amber-800 dark:text-amber-300">
                        You need a resume to apply. Swiping right is disabled until you upload one.
                    </p>
                    <Link
                        href="/resumes"
                        className="shrink-0 text-sm font-medium text-amber-700 dark:text-amber-400 underline hover:no-underline"
                    >
                        Upload resume →
                    </Link>
                </div>
            )}

            {/* Progress + controls row */}
            <div className="flex items-center justify-between gap-3">
                <div className="text-sm text-gray-500 dark:text-gray-400">
                    Job {currentIndex + 1} of {jobs.length}
                    {reviewedCount > 0 && (
                        <span className="ml-3 text-green-600 dark:text-green-400 font-medium">
                            {reviewedCount} reviewed this session
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {/* Filter toggle button */}
                    <button
                        onClick={() => setShowFilters(v => !v)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                            showFilters || activeFilterCount > 0
                                ? 'bg-primary-50 border-primary-200 text-primary-700 dark:bg-primary-900/20 dark:border-primary-700 dark:text-primary-300'
                                : 'bg-gray-100 border-gray-200 text-gray-500 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                        }`}
                    >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h18M7 12h10M11 20h2" />
                        </svg>
                        Preferences
                        {activeFilterCount > 0 && (
                            <span className="ml-0.5 bg-primary-600 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] font-bold">
                                {activeFilterCount}
                            </span>
                        )}
                    </button>

                    {/* Best match / All toggle */}
                    <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5 text-xs font-medium">
                        <button
                            onClick={() => { setFilterMode('top'); setCurrentIndex(0); }}
                            className={`px-3 py-1.5 rounded-md transition-colors ${
                                filterMode === 'top'
                                    ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                            }`}
                        >
                            Best Match
                        </button>
                        <button
                            onClick={() => { setFilterMode('all'); setCurrentIndex(0); }}
                            className={`px-3 py-1.5 rounded-md transition-colors ${
                                filterMode === 'all'
                                    ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                            }`}
                        >
                            All Jobs
                            {hiddenCount > 0 && (
                                <span className="ml-1 text-gray-400">+{hiddenCount}</span>
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* Filter panel */}
            <AnimatePresence>
                {showFilters && (
                    <motion.div
                        key="filters"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                    >
                        <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 flex flex-col gap-4">
                            {/* Work type */}
                            <div>
                                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Prefer Work Type</p>
                                <div className="flex gap-2 flex-wrap">
                                    {(['all', 'Remote', 'Hybrid', 'OnSite'] as WorkplaceFilter[]).map(opt => (
                                        <button
                                            key={opt}
                                            onClick={() => { setWorkplaceFilter(opt); setCurrentIndex(0); }}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                                                workplaceFilter === opt
                                                    ? 'bg-primary-600 border-primary-600 text-white'
                                                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400'
                                            }`}
                                        >
                                            {opt === 'all' ? 'All' : opt === 'OnSite' ? 'On-Site' : opt}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Distance slider (for onsite/hybrid jobs) */}
                            <div>
                                <div className="flex justify-between items-center mb-2">
                                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Max Distance</p>
                                    <span className="text-xs font-medium text-primary-600 dark:text-primary-400">
                                        {DISTANCE_LABELS[distanceLevel]}
                                    </span>
                                </div>
                                <input
                                    type="range"
                                    min={0}
                                    max={3}
                                    step={1}
                                    value={distanceLevel}
                                    onChange={e => { setDistanceLevel(Number(e.target.value)); setCurrentIndex(0); }}
                                    className="w-full h-1.5 rounded-full appearance-none bg-gray-200 dark:bg-gray-700 accent-primary-600 cursor-pointer"
                                />
                                <div className="flex justify-between text-[9px] text-gray-400 mt-1">
                                    {DISTANCE_LABELS.map(l => <span key={l}>{l}</span>)}
                                </div>
                                <p className="text-[10px] text-gray-400 mt-1">Matching jobs sort first — all jobs still shown.</p>
                            </div>

                            {/* Job category tags */}
                            <div>
                                <div className="flex justify-between items-center mb-2">
                                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Job Category</p>
                                    {selectedTags.size > 0 && (
                                        <button
                                            onClick={() => { setSelectedTags(new Set()); setCurrentIndex(0); }}
                                            className="text-[10px] text-primary-600 dark:text-primary-400 hover:underline"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {ALL_TAGS.map(tag => (
                                        <button
                                            key={tag}
                                            onClick={() => toggleTag(tag)}
                                            className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                                                selectedTags.has(tag)
                                                    ? 'bg-violet-600 border-violet-600 text-white'
                                                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-violet-400 hover:text-violet-600 dark:hover:text-violet-400'
                                            }`}
                                        >
                                            {tag}
                                        </button>
                                    ))}
                                </div>
                                {selectedTags.size > 0 && (
                                    <p className="text-[10px] text-gray-400 mt-1.5">Matching jobs sort first — all jobs still shown.</p>
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Hidden jobs note */}
            {filterMode === 'top' && hiddenCount > 0 && !showFilters && (
                <p className="text-xs text-gray-400 dark:text-gray-500 text-center -mt-2">
                    Showing best matches — {hiddenCount} lower-relevance job{hiddenCount !== 1 ? 's' : ''} hidden
                </p>
            )}

            {/* Card stack */}
            <div className="relative w-full" style={{ height: 'calc(100vh - 280px)' }}>
                <AnimatePresence>
                    {nextCard && (
                        <JobCard
                            key={nextCard.id}
                            job={nextCard}
                            onSwipe={() => {}}
                            active={false}
                        />
                    )}
                    {topCard && (
                        <JobCard
                            key={topCard.id}
                            job={topCard}
                            onSwipe={handleSwipe}
                            active={true}
                        />
                    )}
                </AnimatePresence>
            </div>

            {/* Controls */}
            <div className="flex gap-4 justify-center">
                <button
                    onClick={() => handleSwipe('left')}
                    className="px-6 py-3 rounded-full bg-white dark:bg-gray-800 shadow-lg border border-gray-200 dark:border-gray-700 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors font-medium"
                >
                    ← Skip
                </button>
                <button
                    onClick={() => handleSwipe('right')}
                    disabled={!hasResume}
                    title={!hasResume ? 'Upload a resume first' : undefined}
                    className="px-6 py-3 rounded-full bg-white dark:bg-gray-800 shadow-lg border border-gray-200 dark:border-gray-700 text-green-500 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    Apply →
                </button>
            </div>

            {/* Toast */}
            <AnimatePresence>
                {toast && (
                    <motion.div
                        key="toast"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className={`fixed bottom-6 left-1/2 -translate-x-1/2 px-5 py-3 rounded-xl shadow-lg text-sm font-medium z-50 ${
                            toast.type === 'warning'
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-green-50 text-green-800 border border-green-200'
                        }`}
                    >
                        {toast.message}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
