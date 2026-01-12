import Link from 'next/link';
import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';

export default async function DashboardPage() {
    const session = await getSession();

    // Fetch stats (mocked for now, will connect to real data)
    const stats = {
        jobsFound: await db.job.count(),
        jobsReviewed: await db.jobReview.count({
            where: { userId: session?.userId }
        }),
        applicationsPending: await db.application.count({
            where: {
                userId: session?.userId,
                status: 'PENDING_APPROVAL'
            }
        }),
        applicationsSubmitted: await db.application.count({
            where: {
                userId: session?.userId,
                status: 'SUBMITTED'
            }
        }),
    };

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
                <StatsCard
                    label="Total Jobs Found"
                    value={stats.jobsFound}
                    icon="🔍"
                />
                <StatsCard
                    label="Jobs Reviewed"
                    value={stats.jobsReviewed}
                    icon="👀"
                />
                <StatsCard
                    label="Pending Approval"
                    value={stats.applicationsPending}
                    icon="⏳"
                    highlight={stats.applicationsPending > 0}
                />
                <StatsCard
                    label="Submitted"
                    value={stats.applicationsSubmitted}
                    icon="✅"
                />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent Activity */}
                <div className="card">
                    <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white">Recent Activity</h2>
                    <div className="space-y-4">
                        <p className="text-gray-500 text-sm">No recent activity found. Start by scraping jobs!</p>
                        {/* TODO: Add activity list */}
                    </div>
                </div>

                {/* Quick Actions */}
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
                        <form action="/api/scraper/run" method="POST" className="col-span-2">
                            <button type="submit" className="w-full text-left p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-primary-500 transition-colors group">
                                <div className="text-2xl mb-2">🔄</div>
                                <div className="font-medium group-hover:text-primary-600">Run Job Scraper Now</div>
                            </button>
                        </form>
                    </div>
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
                    <p className="text-3xl font-bold text-gray-900 dark:text-white mt-2">{value}</p>
                </div>
                <div className="text-2xl bg-gray-100 dark:bg-gray-800 p-2 rounded-lg">{icon}</div>
            </div>
        </div>
    );
}
