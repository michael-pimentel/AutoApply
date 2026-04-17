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
            <div className="col-span-2 p-3 rounded-lg border border-[#1a1a1a] bg-[#0a0a0a] flex items-center gap-3">
                <div className="w-3.5 h-3.5 border border-[#e4a820] border-t-transparent rounded-full animate-spin shrink-0" />
                <div>
                    <p className="text-xs font-medium text-white">Scraping in progress</p>
                    <p className="text-xs text-zinc-600 mt-0.5">Runs in background. Refresh in a few minutes.</p>
                </div>
            </div>
        );
    }

    if (state === 'done') {
        return (
            <div className="col-span-2 p-3 rounded-lg border border-green-500/20 bg-green-500/5 flex items-center justify-between gap-3">
                <div>
                    <p className="text-xs font-medium text-green-400">Scrape started</p>
                    <p className="text-xs text-zinc-600 mt-0.5">Jobs are being added in the background.</p>
                </div>
                <button onClick={() => window.location.reload()} className="btn-secondary text-xs px-3 py-1.5">
                    Refresh
                </button>
            </div>
        );
    }

    return (
        <button
            onClick={handleClick}
            className="flex items-center justify-between p-3 rounded-lg border border-[#1a1a1a] bg-[#0a0a0a] hover:border-[#2a2a2a] hover:bg-[#111111] transition-all duration-150 group"
        >
            <span className="text-xs font-medium text-zinc-400 group-hover:text-white transition-colors">Run Scraper</span>
            <span className="text-zinc-700 group-hover:text-[#e4a820] transition-colors text-sm">→</span>
        </button>
    );
}
