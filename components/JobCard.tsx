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
}

interface JobCardProps {
    job: Job;
    onSwipe: (direction: 'left' | 'right') => void;
    active: boolean;
}

const TECH_SKILLS = [
    'Python', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'Go', 'Golang',
    'Java', 'C++', 'C#', 'Rust', 'Swift', 'Kotlin', 'Ruby', 'Scala', 'PHP',
    'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Elasticsearch',
    'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'Terraform', 'Linux',
    'Git', 'CI/CD', 'GraphQL', 'gRPC', 'Kafka', 'Spark',
    'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow',
    'Computer Vision', 'NLP', 'CUDA', 'LLM', 'RAG',
    'React Native', 'Flutter', 'iOS', 'Android', 'Vue', 'Angular',
    'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Rails',
    'Distributed Systems', 'Microservices', 'System Design',
    'Data Structures', 'Algorithms', 'OOP', 'Pandas', 'NumPy',
];

const SOURCE_COLORS: Record<string, string> = {
    simplify:   'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300',
    greenhouse: 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300',
    lever:      'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
    ashby:      'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
};

const IS_HTML = (s: string) => /<[a-z][\s\S]*>/i.test(s);
const IS_PLACEHOLDER = (s: string) => s.length < 300 || s.includes('Apply via the job posting link');

function extractSkills(text: string): string[] {
    // Strip HTML tags before skill matching
    const plain = text.replace(/<[^>]*>/g, ' ').toLowerCase();
    return TECH_SKILLS.filter(skill => plain.includes(skill.toLowerCase())).slice(0, 10);
}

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

    // Auto-enrich placeholder descriptions when the card becomes active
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
    // Only run when this card first becomes active
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active]);

    const skills = extractSkills(liveDesc);
    const isHtml = IS_HTML(liveDesc);
    const isPlaceholder = IS_PLACEHOLDER(liveDesc);
    const sourceColor = SOURCE_COLORS[job.source] ?? 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';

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
                    <div className="flex flex-col items-end text-xs text-gray-500 dark:text-gray-400 shrink-0 pt-0.5">
                        <span className="font-medium">{job.location}</span>
                        <span className="mt-0.5">{formatDistanceToNow(new Date(job.dateFound), { addSuffix: true })}</span>
                    </div>
                </div>

                {/* Tags row */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className={`px-2.5 py-0.5 text-xs font-medium rounded-full ${sourceColor}`}>
                        {job.source}
                    </span>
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

                {/* Skill chips */}
                {skills.length > 0 && (
                    <div className="mt-3">
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Skills Mentioned</p>
                        <div className="flex flex-wrap gap-1">
                            {skills.map(skill => (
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
