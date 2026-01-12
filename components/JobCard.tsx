'use client';

import { motion, PanInfo } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';

export interface Job {
    id: string;
    title: string;
    company: string;
    location: string;
    description: string;
    source: string;
    dateFound: Date | string;
}

interface JobCardProps {
    job: Job;
    onSwipe: (direction: 'left' | 'right') => void;
    active: boolean;
}

export default function JobCard({ job, onSwipe, active }: JobCardProps) {
    const handleDragEnd = (event: any, info: PanInfo) => {
        if (info.offset.x > 100) {
            onSwipe('right');
        } else if (info.offset.x < -100) {
            onSwipe('left');
        }
    };

    const variants = {
        top: { zIndex: 50, scale: 1, opacity: 1 },
        hidden: { zIndex: 0, scale: 0.95, opacity: 0 },
        exitRight: { x: 500, opacity: 0, transition: { duration: 0.2 } },
        exitLeft: { x: -500, opacity: 0, transition: { duration: 0.2 } },
    };

    return (
        <motion.div
            className={`absolute w-full max-w-2xl bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden cursor-grab active:cursor-grabbing ${active ? 'pointer-events-auto' : 'pointer-events-none'}`}
            style={{ touchAction: 'none' }}
            drag={active ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={handleDragEnd}
            initial="hidden"
            animate={active ? 'top' : 'hidden'}
            exit="exit"
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        >
            <div className="p-6 sm:p-8 space-y-4">
                {/* Header */}
                <div className="flex justify-between items-start">
                    <div>
                        <h2 className="text-2xl font-bold text-gray-900 dark:text-white line-clamp-2">
                            {job.title}
                        </h2>
                        <div className="mt-1 text-lg font-medium text-primary-600">
                            {job.company}
                        </div>
                    </div>
                    <div className="flex flex-col items-end text-sm text-gray-500 dark:text-gray-400">
                        <span>{job.location}</span>
                        <span>{formatDistanceToNow(new Date(job.dateFound), { addSuffix: true })}</span>
                    </div>
                </div>

                {/* Tags */}
                <div className="flex flex-wrap gap-2">
                    <span className="px-3 py-1 text-xs font-medium rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                        {job.source}
                    </span>
                    <span className="px-3 py-1 text-xs font-medium rounded-full bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300">
                        Internship
                    </span>
                    <span className="px-3 py-1 text-xs font-medium rounded-full bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                        2026
                    </span>
                </div>

                {/* Description Preview */}
                <div className="prose dark:prose-invert max-w-none line-clamp-[10] text-sm text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-900/50 p-4 rounded-lg">
                    <div dangerouslySetInnerHTML={{ __html: job.description }} />
                </div>

                {/* Instructions */}
                {active && (
                    <div className="pt-4 flex justify-between items-center text-sm text-gray-400">
                        <div className="flex items-center gap-2">
                            <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded border border-gray-200 dark:border-gray-600">←</kbd>
                            <span>Skip</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span>Apply</span>
                            <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded border border-gray-200 dark:border-gray-600">→</kbd>
                        </div>
                    </div>
                )}
            </div>

            {/* Swipe Indicators */}
            {active && (
                <>
                    <motion.div
                        className="absolute top-8 right-8 text-6xl font-bold text-green-500 border-4 border-green-500 rounded-lg px-4 -rotate-12 opacity-0"
                        style={{ opacity: 0 }} // Controlled by drag
                    >
                        YES
                    </motion.div>
                    <motion.div
                        className="absolute top-8 left-8 text-6xl font-bold text-red-500 border-4 border-red-500 rounded-lg px-4 rotate-12 opacity-0"
                        style={{ opacity: 0 }} // Controlled by drag
                    >
                        NO
                    </motion.div>
                </>
            )}
        </motion.div>
    );
}
