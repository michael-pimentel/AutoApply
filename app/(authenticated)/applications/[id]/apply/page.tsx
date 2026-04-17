import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import AutoApplyButton from '@/components/AutoApplyButton';

export default async function ApplicationApplyPage({ params }: { params: Promise<{ id: string }> }) {
    const session = await getSession();
    const { id } = await params;

    const application = await db.application.findUnique({
        where: { id },
        include: {
            job: true,
            user: true,
        },
    });

    if (!application || application.userId !== session?.userId) {
        notFound();
    }

    const tailoredResume = await db.tailoredResume.findFirst({
        where: { userId: session.userId, jobId: application.jobId },
    });

    return (
        <div className="max-w-4xl mx-auto space-y-6">
            <header className="border-b pb-6 dark:border-gray-700">
                <Link href="/jobs" className="text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white mb-4 inline-block">
                    ← Back to Jobs
                </Link>
                <div className="flex justify-between items-start">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                            Apply to {application.job.company}
                        </h1>
                        <p className="text-gray-500 mt-1">{application.job.title}</p>
                    </div>
                    <div className="px-3 py-1 bg-yellow-100 text-yellow-800 rounded-full text-sm font-medium">
                        {application.status}
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Left Col: Instructions & Actions */}
                <div className="space-y-6">
                    <section className="card">
                        <h2 className="text-lg font-semibold mb-3">1. Review Tailored Resume</h2>
                        {tailoredResume ? (
                            <div className="space-y-3">
                                <p className="text-sm text-gray-600">
                                    We've customized your resume for this role.
                                </p>
                                <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded border text-sm font-mono h-40 overflow-y-auto whitespace-pre-wrap">
                                    {tailoredResume.content.substring(0, 500)}...
                                </div>
                                <div className="flex gap-2">
                                    <button className="btn-secondary text-sm w-full">
                                        Download PDF
                                    </button>
                                    <button className="btn-secondary text-sm w-full">
                                        Copy Text
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="text-yellow-600 bg-yellow-50 p-4 rounded text-sm">
                                No tailored resume found. You can use your base resume.
                            </div>
                        )}
                    </section>

                    <section className="card bg-primary-50 dark:bg-primary-900/10 border-primary-100 dark:border-primary-900">
                        <h2 className="text-lg font-semibold mb-3 text-primary-900 dark:text-primary-100">
                            2. Submit Application
                        </h2>

                        <div className="space-y-4">
                            <AutoApplyButton id={application.id} />

                            <div className="relative">
                                <div className="absolute inset-0 flex items-center">
                                    <span className="w-full border-t border-gray-200 dark:border-gray-700"></span>
                                </div>
                                <div className="relative flex justify-center text-xs uppercase">
                                    <span className="bg-white dark:bg-gray-800 px-2 text-gray-500">Or Manual</span>
                                </div>
                            </div>

                            <a
                                href={application.job.applyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary w-full flex justify-center items-center gap-2"
                            >
                                Open Job Portal ↗
                            </a>
                        </div>

                        <hr className="border-gray-200 dark:border-gray-700 my-4" />

                        <h3 className="text-sm font-medium mb-2">Did you submit it?</h3>
                        <form action={`/api/applications/${application.id}/submit`} method="POST">
                            <button type="submit" className="w-full py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors">
                                Mark as Submitted
                            </button>
                        </form>
                    </section>
                </div>

                {/* Right Col: Job Description */}
                <div className="card h-fit max-h-[800px] overflow-y-auto">
                    <h2 className="text-lg font-semibold mb-4 sticky top-0 bg-white dark:bg-gray-800 pb-2 border-b">
                        Job Description
                    </h2>
                    <div className="prose dark:prose-invert max-w-none text-sm">
                        <div dangerouslySetInnerHTML={{ __html: application.job.description }} />
                    </div>
                </div>
            </div>
        </div>
    );
}
