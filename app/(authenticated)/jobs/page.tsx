import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import JobReviewInterface from '@/components/JobReviewInterface';

export default async function JobsPage() {
    const session = await getSession();
    const baseResume = session
        ? await db.resume.findFirst({ where: { userId: session.userId, isBase: true } })
        : null;

    return (
        <div className="flex flex-col w-full">
            <div className="mb-6 text-center">
                <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Review Jobs</h1>
                <p className="text-gray-500 mt-2">Swipe right to apply, left to skip.</p>
            </div>

            <JobReviewInterface hasResume={!!baseResume} />
        </div>
    );
}
