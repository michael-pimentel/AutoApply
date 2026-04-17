'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import JobCard, { Job } from './JobCard';

interface JobReviewInterfaceProps {
    hasResume: boolean;
}

type FilterMode = 'top' | 'all';

const MIN_SCORE_FOR_TOP = 50;

export default function JobReviewInterface({ hasResume }: JobReviewInterfaceProps) {
    const [allJobs, setAllJobs] = useState<Job[]>([]);
    const [filterMode, setFilterMode] = useState<FilterMode>('top');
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

    // Filter jobs based on mode — "top" hides low-relevance jobs
    const jobs = useMemo(() => {
        if (filterMode === 'all') return allJobs;
        const filtered = allJobs.filter(j => (j.relevanceScore ?? 50) >= MIN_SCORE_FOR_TOP);
        // Fall back to all jobs if filtering leaves nothing
        return filtered.length > 0 ? filtered : allJobs;
    }, [allJobs, filterMode]);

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

    // Count how many jobs are hidden by the current filter
    const hiddenCount = filterMode === 'top'
        ? allJobs.filter(j => (j.relevanceScore ?? 50) < MIN_SCORE_FOR_TOP).length
        : 0;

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

            {/* Progress + filter toggle */}
            <div className="flex items-center justify-between gap-3">
                <div className="text-sm text-gray-500 dark:text-gray-400">
                    Job {currentIndex + 1} of {jobs.length}
                    {reviewedCount > 0 && (
                        <span className="ml-3 text-green-600 dark:text-green-400 font-medium">
                            {reviewedCount} reviewed this session
                        </span>
                    )}
                </div>

                {/* Filter mode toggle */}
                <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5 text-xs font-medium shrink-0">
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

            {/* Hidden jobs note */}
            {filterMode === 'top' && hiddenCount > 0 && (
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
