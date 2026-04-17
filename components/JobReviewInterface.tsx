'use client';

import { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import JobCard, { Job } from './JobCard';

interface JobReviewInterfaceProps {
    hasResume: boolean;
}

export default function JobReviewInterface({ hasResume }: JobReviewInterfaceProps) {
    const [jobs, setJobs] = useState<Job[]>([]);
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
            setJobs(data.jobs || []);
        } catch (error) {
            console.error('Failed to fetch jobs', error);
        } finally {
            setLoading(false);
        }
    };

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

        // Open apply URL immediately (before async fetch) to avoid popup blockers
        if (direction === 'right') {
            window.open(currentJob.applyUrl, '_blank', 'noopener,noreferrer');
        }

        // Advance the card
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

    if (isDone) {
        return (
            <div className="text-center py-20">
                <div className="text-6xl mb-4">🎉</div>
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">All caught up!</h2>
                <p className="text-gray-500 mt-2">
                    You reviewed {reviewedCount} job{reviewedCount !== 1 ? 's' : ''} this session.
                </p>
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

            {/* Progress */}
            <div className="text-sm text-gray-500 dark:text-gray-400 text-center">
                Job {currentIndex + 1} of {jobs.length}
                {reviewedCount > 0 && (
                    <span className="ml-3 text-green-600 dark:text-green-400 font-medium">
                        {reviewedCount} reviewed this session
                    </span>
                )}
            </div>

            {/* Card stack */}
            <div className="relative w-full" style={{ height: 'calc(100vh - 260px)' }}>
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
