import Link from 'next/link';
import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { formatDistanceToNow } from 'date-fns';
import ScraperButton from '@/components/ScraperButton';

const STATUS_META: Record<string, { icon: string; label: string; color: string }> = {
    SUBMITTED:        { icon: '✅', label: 'Submitted',        color: 'text-green-600 dark:text-green-400' },
    PENDING_APPROVAL: { icon: '⏳', label: 'Pending Approval', color: 'text-yellow-600 dark:text-yellow-400' },
    DRAFT:            { icon: '⏳', label: 'Tailoring Resume', color: 'text-yellow-600 dark:text-yellow-400' },
    REJECTED:         { icon: '✕',  label: 'Deleted',          color: 'text-gray-400' },
    FAILED:           { icon: '⚠️', label: 'Failed',           color: 'text-orange-500' },
};

const SOURCE_LABELS: Record<string, string> = {
    simplify:   'SimplifyJobs',
    greenhouse: 'Greenhouse',
    lever:      'Lever',
    ashby:      'Ashby',
    'company-website': 'Company Site',
};

export default async function DashboardPage() {
    const session = await getSession();

    const [jobsFound, jobsReviewed, applicationsPending, applicationsSubmitted, recentApplications, jobsBySource] =
        await Promise.all([
            db.job.count(),
            db.jobReview.count({ where: { userId: session?.userId } }),
            db.application.count({ where: { userId: session?.userId, status: 'PENDING_APPROVAL' } }),
            db.application.count({ where: { userId: session?.userId, status: 'SUBMITTED' } }),
            db.application.findMany({
                where: { userId: session?.userId },
                include: { job: { select: { title: true, company: true } } },
                orderBy: { updatedAt: 'desc' },
                take: 8,
            }),
            db.job.groupBy({
                by: ['source'],
                _count: { id: true },
                orderBy: { _count: { id: 'desc' } },
            }),
        ]);

    return (
        <div className="space-y-6">
            <header className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
                    <p className="text-gray-500 dark:text-gray-400">Welcome back! Here's your application overview.</p>
                </div>
                <Link href="/jobs" className="btn-primary">
                    Start Reviewing Jobs
                </Link>
            </header>

            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <StatsCard label="Total Jobs Found"   value={jobsFound}             icon="🔍" />
                <StatsCard label="Jobs Reviewed"      value={jobsReviewed}          icon="👀" />
                <StatsCard label="Pending Approval"   value={applicationsPending}   icon="⏳" highlight={applicationsPending > 0} />
                <StatsCard label="Submitted"          value={applicationsSubmitted} icon="✅" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent Activity */}
                <div className="card">
                    <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white">Recent Activity</h2>
                    {recentApplications.length === 0 ? (
                        <p className="text-gray-500 text-sm">No activity yet. Start by scraping jobs!</p>
                    ) : (
                        <ul className="space-y-3">
                            {recentApplications.map(app => {
                                const meta = STATUS_META[app.status] ?? { icon: '•', label: app.status, color: 'text-gray-400' };
                                return (
                                    <li key={app.id} className="flex items-center justify-between gap-3 text-sm">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span>{meta.icon}</span>
                                            <span className="truncate text-gray-800 dark:text-gray-200 font-medium">
                                                {app.job.title}
                                            </span>
                                            <span className="text-gray-400 shrink-0">@ {app.job.company}</span>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className={`font-medium ${meta.color}`}>{meta.label}</span>
                                            <span className="text-gray-400">
                                                {formatDistanceToNow(new Date(app.updatedAt), { addSuffix: true })}
                                            </span>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {/* Quick Actions + Source Breakdown */}
                <div className="space-y-6">
                    <div className="card">
                        <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white">Quick Actions</h2>
                        <div className="grid grid-cols-2 gap-4">
                            <Link href="/resumes" className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-primary-500 transition-colors group">
                                <div className="text-2xl mb-2">📄</div>
                                <div className="font-medium group-hover:text-primary-600">Upload Resume</div>
                            </Link>
                            <Link href="/autopilot" className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-primary-500 transition-colors group">
                                <div className="text-2xl mb-2">🤖</div>
                                <div className="font-medium group-hover:text-primary-600">Configure Bot</div>
                            </Link>
                            <ScraperButton />
                        </div>
                    </div>

                    {/* Jobs by Source */}
                    {jobsBySource.length > 0 && (
                        <div className="card">
                            <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white">Jobs by Source</h2>
                            <ul className="space-y-2">
                                {jobsBySource.map(row => (
                                    <li key={row.source} className="flex items-center justify-between text-sm">
                                        <span className="text-gray-700 dark:text-gray-300">
                                            {SOURCE_LABELS[row.source] ?? row.source}
                                        </span>
                                        <span className="font-mono font-semibold text-gray-900 dark:text-white tabular-nums">
                                            {row._count.id.toLocaleString()}
                                        </span>
                                    </li>
                                ))}
                                <li className="flex items-center justify-between text-sm pt-2 border-t border-gray-100 dark:border-gray-800">
                                    <span className="font-medium text-gray-700 dark:text-gray-300">Total</span>
                                    <span className="font-mono font-bold text-gray-900 dark:text-white tabular-nums">
                                        {jobsBySource.reduce((sum, r) => sum + r._count.id, 0).toLocaleString()}
                                    </span>
                                </li>
                            </ul>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function StatsCard({ label, value, icon, highlight = false }: { label: string; value: number; icon: string; highlight?: boolean }) {
    return (
        <div className={`card ${highlight ? 'ring-2 ring-primary-500' : ''}`}>
            <div className="flex justify-between items-start">
                <div>
                    <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>
                    <p className="text-3xl font-bold text-gray-900 dark:text-white mt-2">{value.toLocaleString()}</p>
                </div>
                <div className="text-2xl bg-gray-100 dark:bg-gray-800 p-2 rounded-lg">{icon}</div>
            </div>
        </div>
    );
}
