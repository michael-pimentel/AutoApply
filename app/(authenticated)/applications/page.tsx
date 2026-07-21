import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import ApplicationsList from '@/components/ApplicationsList';

export default async function ApplicationsPage() {
    const session = await getSession();

    const applications = await db.application.findMany({
        where: { userId: session?.userId },
        include: { job: { include: { company: true } } },
        orderBy: { createdAt: 'desc' },
    });

    // Serialize dates before passing to client component
    const serialized = applications.map(a => ({
        id: a.id,
        status: a.status,
        submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
        createdAt: a.createdAt.toISOString(),
        job: a.job ? {
            id: a.job.id,
            title: a.job.title,
            company: a.job.company.name,
            location: a.job.location,
            applyUrl: a.job.applyUrl,
        } : null,
    }));

    return (
        <div className="max-w-5xl mx-auto">
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-8">Applications</h1>
            <ApplicationsList initialApplications={serialized} />
        </div>
    );
}
