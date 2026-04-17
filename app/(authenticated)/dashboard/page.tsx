import Link from 'next/link';
import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { formatDistanceToNow } from 'date-fns';
import ScraperButton from '@/components/ScraperButton';

const STATUS_META: Record<string, { label: string; color: string; dot: string }> = {
    SUBMITTED:        { label: 'Submitted',        color: 'text-green-400',  dot: 'bg-green-400'  },
    PENDING_APPROVAL: { label: 'Pending Approval', color: 'text-[#e4a820]',  dot: 'bg-[#e4a820]'  },
    DRAFT:            { label: 'Tailoring',         color: 'text-[#e4a820]',  dot: 'bg-[#e4a820]'  },
    REJECTED:         { label: 'Rejected',          color: 'text-zinc-600',   dot: 'bg-zinc-600'   },
    FAILED:           { label: 'Failed',            color: 'text-red-400',    dot: 'bg-red-400'    },
};

const SOURCE_LABELS: Record<string, string> = {
    simplify:          'SimplifyJobs',
    greenhouse:        'Greenhouse',
    lever:             'Lever',
    ashby:             'Ashby',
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
        <div className="space-y-8 animate-fade-in">

            {/* Header */}
            <div className="flex items-start justify-between pt-4">
                <div>
                    <h1 className="text-2xl font-semibold text-white tracking-tight">Dashboard</h1>
                    <p className="text-zinc-500 text-sm mt-1">Your application overview at a glance</p>
                </div>
                <Link href="/jobs" className="btn-primary">
                    Review Jobs
                </Link>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard label="Total Jobs"       value={jobsFound}             />
                <StatCard label="Jobs Reviewed"    value={jobsReviewed}          />
                <StatCard label="Needs Approval"   value={applicationsPending}   highlight={applicationsPending > 0} />
                <StatCard label="Submitted"        value={applicationsSubmitted} accent />
            </div>

            <div className="grid lg:grid-cols-5 gap-4">

                {/* Recent Activity — wider */}
                <div className="lg:col-span-3 card">
                    <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-widest mb-5">Recent Activity</h2>
                    {recentApplications.length === 0 ? (
                        <div className="text-center py-10">
                            <p className="text-zinc-600 text-sm">No activity yet.</p>
                            <p className="text-zinc-700 text-xs mt-1">Scrape some jobs to get started.</p>
                        </div>
                    ) : (
                        <ul className="space-y-3">
                            {recentApplications.map(app => {
                                const meta = STATUS_META[app.status] ?? { label: app.status, color: 'text-zinc-400', dot: 'bg-zinc-600' };
                                return (
                                    <li key={app.id} className="flex items-center justify-between gap-4 py-2 border-b border-[#111111] last:border-0">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dot}`} />
                                            <div className="min-w-0">
                                                <p className="text-white text-sm font-medium truncate">{app.job.title}</p>
                                                <p className="text-zinc-500 text-xs">{app.job.company}</p>
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className={`text-xs font-medium ${meta.color}`}>{meta.label}</p>
                                            <p className="text-zinc-600 text-xs mt-0.5">
                                                {formatDistanceToNow(new Date(app.updatedAt), { addSuffix: true })}
                                            </p>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {/* Right column */}
                <div className="lg:col-span-2 space-y-4">

                    {/* Quick Actions */}
                    <div className="card">
                        <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-widest mb-4">Quick Actions</h2>
                        <div className="grid grid-cols-2 gap-2">
                            <QuickAction href="/resumes" label="Upload Resume" />
                            <QuickAction href="/autopilot" label="Configure Bot" />
                            <QuickAction href="/applications" label="Applications" />
                            <ScraperButton />
                        </div>
                    </div>

                    {/* Jobs by source */}
                    {jobsBySource.length > 0 && (
                        <div className="card">
                            <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-widest mb-4">Jobs by Source</h2>
                            <ul className="space-y-2.5">
                                {jobsBySource.map(row => (
                                    <li key={row.source} className="flex items-center justify-between text-sm">
                                        <span className="text-zinc-400">{SOURCE_LABELS[row.source] ?? row.source}</span>
                                        <span className="font-mono text-white text-xs tabular-nums">
                                            {row._count.id.toLocaleString()}
                                        </span>
                                    </li>
                                ))}
                                <li className="flex items-center justify-between text-sm pt-2.5 border-t border-[#1a1a1a]">
                                    <span className="text-zinc-300 font-medium">Total</span>
                                    <span className="font-mono text-[#e4a820] font-semibold text-xs tabular-nums">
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

function StatCard({ label, value, highlight = false, accent = false }: {
    label: string; value: number; highlight?: boolean; accent?: boolean;
}) {
    return (
        <div className={`rounded-xl border p-5 transition-colors ${
            highlight ? 'border-[#e4a820]/30 bg-[#e4a820]/5' :
            'border-[#1a1a1a] bg-[#0f0f0f]'
        }`}>
            <p className="text-xs text-zinc-500 font-medium mb-2">{label}</p>
            <p className={`text-3xl font-bold tracking-tight ${
                accent ? 'text-[#e4a820]' :
                highlight ? 'text-[#e4a820]' :
                'text-white'
            }`}>
                {value.toLocaleString()}
            </p>
        </div>
    );
}

function QuickAction({ href, label }: { href: string; label: string }) {
    return (
        <Link
            href={href}
            className="flex items-center justify-between p-3 rounded-lg border border-[#1a1a1a] bg-[#0a0a0a] hover:border-[#2a2a2a] hover:bg-[#111111] transition-all duration-150 group"
        >
            <span className="text-xs font-medium text-zinc-400 group-hover:text-white transition-colors">{label}</span>
            <span className="text-zinc-700 group-hover:text-[#e4a820] transition-colors text-sm">→</span>
        </Link>
    );
}
