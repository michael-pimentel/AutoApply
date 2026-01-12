import JobReviewInterface from '@/components/JobReviewInterface';

export default function JobsPage() {
    return (
        <div className="flex flex-col items-center">
            <div className="mb-8 text-center">
                <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Review Jobs</h1>
                <p className="text-gray-500 mt-2">Swipe right to apply, left to skip.</p>
            </div>

            <JobReviewInterface />
        </div>
    );
}
