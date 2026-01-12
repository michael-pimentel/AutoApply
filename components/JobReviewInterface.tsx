'use client';

import { useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import JobCard, { Job } from './JobCard';

export default function JobReviewInterface() {
    const [jobs, setJobs] = useState<Job[]>([]);
    const [loading, setLoading] = useState(true);
    const [currentIndex, setCurrentIndex] = useState(0);

    useEffect(() => {
        fetchJobs();
    }, []);

    const fetchJobs = async () => {
        try {
            const res = await fetch('/api/jobs');
            const data = await res.json();
            setJobs(data.jobs || []);
        } catch (error) {
            console.error('Failed to fetch jobs', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSwipe = async (direction: 'left' | 'right') => {
        const currentJob = jobs[currentIndex];
        if (!currentJob) return;

        // Optimistic UI update: Move to next card immediately
        setCurrentIndex(prev => prev + 1);

        const decision = direction === 'right' ? 'YES' : 'NO';

        try {
            await fetch(`/api/jobs/${currentJob.id}/review`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ decision }),
            });
        } catch (error) {
            console.error('Failed to submit review', error);
            // Revert if failed? For simpler UX, we might just ignore or show toast
        }
    };

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'ArrowLeft' || e.key === 'j') {
                handleSwipe('left');
            } else if (e.key === 'ArrowRight' || e.key === 'k') {
                handleSwipe('right');
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [currentIndex, jobs]); // Re-bind when index changes (or use callback ref)

    if (loading) {
        return (
            <div className="flex justify-center items-center h-96">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
            </div>
        );
    }

    if (jobs.length === 0 || currentIndex >= jobs.length) {
        return (
            <div className="text-center py-20">
                <div className="text-6xl mb-4">🎉</div>
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">All caught up!</h2>
                <p className="text-gray-500 mt-2">No more new jobs to review right now.</p>
                <button
                    onClick={() => window.location.reload()}
                    className="mt-6 btn-secondary"
                >
                    Check again
                </button>
            </div>
        );
    }

    // We show a stack of cards. Only the top one is interactive.
    // We'll render the top card and maybe one below it for visual stacking.
    const topCard = jobs[currentIndex];
    const nextCard = jobs[currentIndex + 1];

    return (
        <div className="relative h-[600px] w-full max-w-2xl mx-auto flex items-center justify-center">
            <AnimatePresence>
                {nextCard && (
                    <JobCard
                        key={nextCard.id}
                        job={nextCard}
                        onSwipe={() => { }}
                        active={false} // Background card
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

            {/* Controls */}
            <div className="absolute -bottom-20 flex gap-4">
                <button
                    onClick={() => handleSwipe('left')}
                    className="p-4 rounded-full bg-white dark:bg-gray-800 shadow-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                >
                    ✕ Skip (Left)
                </button>
                <button
                    onClick={() => handleSwipe('right')}
                    className="p-4 rounded-full bg-white dark:bg-gray-800 shadow-lg text-green-500 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors"
                >
                    Apply (Right) ✓
                </button>
            </div>
        </div>
    );
}
