import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import ResumeUploader from '@/components/ResumeUploader';
import ResumeCard from '@/components/ResumeCard';

export default async function ResumesPage() {
    const session = await getSession();

    const resumes = await db.resume.findMany({
        where: { userId: session?.userId },
        orderBy: { createdAt: 'desc' },
    });

    const serialized = resumes.map(r => ({
        id: r.id,
        filename: r.filename,
        isBase: r.isBase,
        createdAt: r.createdAt.toISOString(),
    }));

    return (
        <div className="max-w-4xl mx-auto space-y-8">
            <div>
                <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">My Resumes</h1>
                <p className="text-gray-500">Upload your base resume, preview it, and get AI feedback.</p>
            </div>

            <div className="card">
                <h2 className="text-xl font-semibold mb-6 text-gray-900 dark:text-white">Upload New Resume</h2>
                <ResumeUploader />
            </div>

            {serialized.length > 0 && (
                <div className="space-y-4">
                    <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Your Resumes</h2>
                    {serialized.map(r => (
                        <ResumeCard key={r.id} {...r} />
                    ))}
                </div>
            )}

            {serialized.length === 0 && (
                <p className="text-gray-500 italic">No resumes uploaded yet.</p>
            )}
        </div>
    );
}
