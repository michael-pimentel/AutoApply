'use client';

import { useState } from 'react';

export default function ResumeCheckerPage() {
    const [jobDescription, setJobDescription] = useState('');
    const [resumeText, setResumeText] = useState(''); // Simple text input for MVP
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<any>(null);

    const handleCheck = async () => {
        if (!jobDescription || !resumeText) return;

        setLoading(true);
        try {
            const res = await fetch('/api/resumes/check', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jobDescription, resumeText }),
            });
            const data = await res.json();
            setResult(data);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-4xl mx-auto space-y-8">
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Resume Checker</h1>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Job Description</label>
                        <textarea
                            className="w-full h-64 p-3 border rounded-lg focus:ring-2 focus:ring-primary-500 dark:bg-gray-800 dark:border-gray-700"
                            placeholder="Paste the job description here..."
                            value={jobDescription}
                            onChange={(e) => setJobDescription(e.target.value)}
                        />
                    </div>
                </div>
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Resume Content</label>
                        <textarea
                            className="w-full h-64 p-3 border rounded-lg focus:ring-2 focus:ring-primary-500 dark:bg-gray-800 dark:border-gray-700"
                            placeholder="Paste your resume text here..."
                            value={resumeText}
                            onChange={(e) => setResumeText(e.target.value)}
                        />
                        {/* TODO: Add file picker later */}
                    </div>
                </div>
            </div>

            <div className="flex justify-center">
                <button
                    onClick={handleCheck}
                    disabled={loading || !jobDescription || !resumeText}
                    className="btn-primary w-full max-w-sm disabled:opacity-50"
                >
                    {loading ? 'Analyzing...' : 'Check Match'}
                </button>
            </div>

            {result && (
                <div className="card bg-white dark:bg-gray-800 border-2 border-primary-100 dark:border-primary-900">
                    <div className="flex items-center gap-4 mb-6">
                        <div className={`text-4xl font-bold ${result.score > 70 ? 'text-green-600' : 'text-yellow-600'}`}>
                            {result.score}%
                        </div>
                        <div>
                            <h3 className="text-xl font-bold">Fit Score</h3>
                            <p className="text-gray-500">Based on keyword matching and relevance</p>
                        </div>
                    </div>

                    <div className="space-y-6">
                        <div>
                            <h4 className="font-semibold text-red-600 mb-2">Missing Keywords</h4>
                            <div className="flex flex-wrap gap-2">
                                {result.missingKeywords?.map((kw: string) => (
                                    <span key={kw} className="px-2 py-1 bg-red-50 text-red-700 rounded text-sm border border-red-100">
                                        {kw}
                                    </span>
                                ))}
                            </div>
                        </div>

                        <div>
                            <h4 className="font-semibold text-blue-600 mb-2">Suggestions</h4>
                            <ul className="list-disc pl-5 space-y-1 text-gray-700 dark:text-gray-300">
                                {result.suggestions?.map((s: string, i: number) => (
                                    <li key={i}>{s}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
