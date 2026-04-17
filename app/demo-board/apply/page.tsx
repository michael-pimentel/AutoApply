'use client';

import { useState } from 'react';

export default function DemoBoardApplyPage() {
    const [submitted, setSubmitted] = useState(false);

    if (submitted) {
        return (
            <div className="max-w-md mx-auto mt-20 text-center space-y-4">
                <div className="text-5xl">🎉</div>
                <h1 className="text-2xl font-bold text-green-600">Application Received!</h1>
                <p className="text-gray-600">This was a successful demo of the Auto-Apply bot.</p>
                <button onClick={() => setSubmitted(false)} className="btn-secondary">Try Again</button>
            </div>
        );
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitted(true);
    };

    return (
        <div className="max-w-2xl mx-auto py-12 px-4">
            <header className="mb-10">
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-12 h-12 bg-primary-600 rounded-lg flex items-center justify-center text-white text-xl font-bold">A</div>
                    <h1 className="text-3xl font-bold">Acme Corp</h1>
                </div>
                <h2 className="text-xl text-gray-700">Senior Software Engineer (Frontend)</h2>
                <p className="text-gray-500 mt-2">Remote • Full-time</p>
            </header>

            <form onSubmit={handleSubmit} className="space-y-8 bg-white p-8 rounded-xl shadow-sm border border-gray-100">
                <div className="space-y-6">
                    <h3 className="text-lg font-semibold border-b pb-2">Personal Information</h3>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700">First Name *</label>
                            <input id="first_name" required className="w-full p-2 border rounded focus:ring-2 focus:ring-primary-500 outline-none" placeholder="First Name" />
                        </div>
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-gray-700">Last Name *</label>
                            <input id="last_name" required className="w-full p-2 border rounded focus:ring-2 focus:ring-primary-500 outline-none" placeholder="Last Name" />
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label className="text-sm font-medium text-gray-700">Email *</label>
                        <input id="email" type="email" required className="w-full p-2 border rounded focus:ring-2 focus:ring-primary-500 outline-none" placeholder="Email Address" />
                    </div>

                    <div className="space-y-1">
                        <label className="text-sm font-medium text-gray-700">Phone *</label>
                        <input id="phone" required className="w-full p-2 border rounded focus:ring-2 focus:ring-primary-500 outline-none" placeholder="Phone Number" />
                    </div>
                </div>

                <div className="space-y-6">
                    <h3 className="text-lg font-semibold border-b pb-2">Links</h3>
                    <div className="space-y-1">
                        <label className="text-sm font-medium text-gray-700">LinkedIn URL</label>
                        <input id="linkedin" className="w-full p-2 border rounded focus:ring-2 focus:ring-primary-500 outline-none" placeholder="https://linkedin.com/in/..." />
                    </div>
                    <div className="space-y-1">
                        <label className="text-sm font-medium text-gray-700">Portfolio URL</label>
                        <input id="portfolio" className="w-full p-2 border rounded focus:ring-2 focus:ring-primary-500 outline-none" placeholder="https://..." />
                    </div>
                </div>

                <div className="space-y-6">
                    <h3 className="text-lg font-semibold border-b pb-2">Resume</h3>
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center bg-gray-50">
                        <input id="resume_upload" type="file" className="hidden" />
                        <label htmlFor="resume_upload" className="cursor-pointer">
                            <div className="text-3xl mb-2">📄</div>
                            <p className="text-sm text-gray-600">Click to upload or drag and drop</p>
                            <p className="text-xs text-gray-400 mt-1">PDF or DOCX (Max 5MB)</p>
                        </label>
                    </div>
                </div>

                <button type="submit" className="btn-primary w-full py-3 text-lg font-bold">
                    Submit Application
                </button>
            </form>
        </div>
    );
}
