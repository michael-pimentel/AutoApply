import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { Application, Job } from '@prisma/client';
import { formatDistanceToNow } from 'date-fns';

type ApplicationWithJob = Application & { job: Job };

export default async function ApplicationsPage() {
    const session = await getSession();

    const applications = await db.application.findMany({
        where: { userId: session?.userId },
        include: {
            job: true,
        },
        orderBy: { createdAt: 'desc' },
    });

    const pending = applications.filter((a: ApplicationWithJob) => a.status === 'PENDING_APPROVAL');
    const drafts = applications.filter((a: ApplicationWithJob) => a.status === 'DRAFT'); // Drafts created during Resume Tailoring
    const submitted = applications.filter((a: ApplicationWithJob) => a.status === 'SUBMITTED');

    return (
        <div className="max-w-5xl mx-auto space-y-8">
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Applications</h1>

            <section>
                <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white flex items-center gap-2">
                    ⏳ Pending Approval
                    <span className="text-sm font-normal text-gray-500 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full">{pending.length + drafts.length}</span>
                </h2>

                {[...pending, ...drafts].length === 0 ? (
                    <p className="text-gray-500 italic">No applications pending approval.</p>
                ) : (
                    <div className="grid gap-4">
                        {[...pending, ...drafts].map((app: ApplicationWithJob) => (
                            <div key={app.id} className="card border-l-4 border-l-yellow-500">
                                <div className="flex justify-between items-start">
                                    <div>
                                        <h3 className="text-lg font-bold text-gray-900 dark:text-white">{app.job.title}</h3>
                                        <p className="text-gray-600 dark:text-gray-300">{app.job.company}</p>
                                        <div className="mt-2 text-sm text-gray-500">
                                            {app.status === 'DRAFT' ? 'Resume Tailored - Ready to Review' : 'Ready to Submit'}
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                        <form action={`/api/applications/${app.id}/reject`} method="POST">
                                            <button type="submit" className="btn-secondary text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40">
                                                Delete
                                            </button>
                                        </form>
                                        <form action={`/api/applications/${app.id}/approve`} method="POST">
                                            <button type="submit" className="btn-primary">
                                                Approve & Submit
                                            </button>
                                        </form>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <section>
                <h2 className="text-xl font-semibold mb-4 text-gray-900 dark:text-white">✅ Submitted</h2>
                <div className="card divide-y divide-gray-100 dark:divide-gray-800 p-0 overflow-hidden">
                    {submitted.length === 0 ? (
                        <div className="p-6 text-gray-500 italic">No submitted applications yet.</div>
                    ) : (
                        submitted.map((app: ApplicationWithJob) => (
                            <div key={app.id} className="p-6 flex justify-between items-center hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                                <div>
                                    <h3 className="font-medium text-gray-900 dark:text-white">{app.job.title}</h3>
                                    <p className="text-sm text-gray-600 dark:text-gray-400">{app.job.company}</p>
                                </div>
                                <div className="text-sm text-gray-500">
                                    {app.submittedAt ? formatDistanceToNow(new Date(app.submittedAt), { addSuffix: true }) : 'Just now'}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </section>
        </div>
    );
}
