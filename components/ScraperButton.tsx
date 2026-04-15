'use client';

import { useState } from 'react';

export default function ScraperButton() {
    const [state, setState] = useState<'idle' | 'running' | 'done'>('idle');

    async function handleClick() {
        setState('running');
        try {
            await fetch('/api/scraper/run', { method: 'POST' });
            setState('done');
        } catch {
            setState('idle');
        }
    }

    if (state === 'running') {
        return (
            <div className="col-span-2 p-4 border border-blue-200 dark:border-blue-800 rounded-lg bg-blue-50 dark:bg-blue-900/20">
                <div className="flex items-center gap-3">
                    <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
                    <div>
                        <div className="font-medium text-blue-700 dark:text-blue-300">Scraping in progress...</div>
                        <div className="text-sm text-blue-600 dark:text-blue-400">This runs in the background. Refresh the page in a few minutes to see new jobs.</div>
                    </div>
                </div>
            </div>
        );
    }

    if (state === 'done') {
        return (
            <div className="col-span-2 p-4 border border-green-200 dark:border-green-800 rounded-lg bg-green-50 dark:bg-green-900/20">
                <div className="flex items-center justify-between">
                    <div>
                        <div className="font-medium text-green-700 dark:text-green-300">Scrape started successfully</div>
                        <div className="text-sm text-green-600 dark:text-green-400">Jobs are being added in the background. Refresh this page to see updated counts.</div>
                    </div>
                    <button
                        onClick={() => window.location.reload()}
                        className="btn-primary text-sm"
                    >
                        Refresh
                    </button>
                </div>
            </div>
        );
    }

    return (
        <button
            onClick={handleClick}
            className="col-span-2 text-left p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-primary-500 transition-colors group"
        >
            <div className="text-2xl mb-2">🔄</div>
            <div className="font-medium group-hover:text-primary-600">Run Job Scraper Now</div>
        </button>
    );
}
