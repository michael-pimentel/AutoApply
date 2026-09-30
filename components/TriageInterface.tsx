'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { formatDistanceToNow } from 'date-fns';

export interface TriageJob {
    id: string;
    title: string;
    companyId: string;
    companyName: string;
    location: string | null;
    remote: boolean;
    applyUrl: string;
    postedAt: string | null;
    firstSeenAt: string;
    hasRealPostedDate: boolean; // false = postedAt is a firstSeenAt fallback, not a real ATS-reported date
    descriptionHtml: string | null;
    descriptionText: string | null;
    heuristicScore: number | null;
    llmScore: number | null;
    llmReason: string | null;
    status: 'NEW' | 'SHORTLIST' | 'SKIP' | 'APPLIED';
}

interface TriageStats {
    newToday: number;
    remaining: number;
    shortlisted: number;
    appliedThisWeek: number;
}

interface TriageInterfaceProps {
    initialJobs: TriageJob[];
    stats: TriageStats;
    hasResume: boolean;
    initialKeywords: string[];
}

const ROW_HEIGHT = 72;
const SCORE_FETCH_DELAY_MS = 400; // debounce so fast j/k scrolling doesn't burst-fire LLM calls

function ScoreBadge({ label, score, color }: { label: string; score: number; color: string }) {
    return (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono ${color}`}>
            {label} {score}
        </span>
    );
}

/** "posted 3d ago" for a real ATS-reported date, "~seen 3d ago" when it's a firstSeenAt fallback. */
function dateLabel(job: Pick<TriageJob, 'postedAt' | 'firstSeenAt' | 'hasRealPostedDate'>): string {
    const date = new Date(job.postedAt ?? job.firstSeenAt);
    const distance = formatDistanceToNow(date, { addSuffix: true });
    return job.hasRealPostedDate ? `posted ${distance}` : `~seen ${distance}`;
}

function scoreColor(score: number): string {
    if (score >= 70) return 'bg-green-500/10 text-green-400 border border-green-500/20';
    if (score >= 45) return 'bg-[#e4a820]/10 text-[#e4a820] border border-[#e4a820]/20';
    return 'bg-red-500/10 text-red-400 border border-red-500/20';
}

export default function TriageInterface({ initialJobs, stats: initialStats, hasResume, initialKeywords }: TriageInterfaceProps) {
    const [jobs, setJobs] = useState<TriageJob[]>(initialJobs);
    const [selectedId, setSelectedId] = useState<string | null>(initialJobs[0]?.id ?? null);
    const [stats, setStats] = useState<TriageStats>(initialStats);
    const [remoteOnly, setRemoteOnly] = useState(false);
    const [minScore, setMinScore] = useState(0);
    const [search, setSearch] = useState('');
    const [scoringJobId, setScoringJobId] = useState<string | null>(null);
    const [scoreError, setScoreError] = useState<string | null>(null);
    const [scanning, setScanning] = useState(false);
    const [scanError, setScanError] = useState<string | null>(null);
    const [keywordsText, setKeywordsText] = useState(initialKeywords.join(', '));
    const [savingKeywords, setSavingKeywords] = useState(false);
    const [keywordsSaved, setKeywordsSaved] = useState(false);
    const [keywordsError, setKeywordsError] = useState<string | null>(null);

    const parentRef = useRef<HTMLDivElement>(null);

    // Runs the same scrape ingest normally runs on, then reloads so the list reflects
    // whatever's new/updated/closed -- a full reload (not just refetching props) because
    // `jobs` state is seeded from `initialJobs` only once, on mount.
    const handleScan = useCallback(async () => {
        setScanning(true);
        setScanError(null);
        try {
            const res = await fetch('/api/ingest/trigger', { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Scan failed');
            window.location.reload();
        } catch (err) {
            setScanError(err instanceof Error ? err.message : 'Scan failed');
            setScanning(false);
        }
    }, []);

    // Keywords control what "Scan for new jobs" stores at all (see lib/ingest.ts) --
    // saving here only updates what future scans keep, it doesn't touch the current list.
    const handleSaveKeywords = useCallback(async () => {
        const keywords = keywordsText.split(',').map(k => k.trim()).filter(Boolean);
        setSavingKeywords(true);
        setKeywordsError(null);
        setKeywordsSaved(false);
        try {
            const res = await fetch('/api/filter-prefs', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ keywords }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Save failed');
            setKeywordsText(data.keywords.join(', ')); // show what was stored (deduped)
            setKeywordsSaved(true);
        } catch (err) {
            setKeywordsError(err instanceof Error ? err.message : 'Save failed');
        } finally {
            setSavingKeywords(false);
        }
    }, [keywordsText]);

    const visibleJobs = useMemo(() => {
        const q = search.trim().toLowerCase();
        return jobs.filter(j => {
            if (remoteOnly && !j.remote) return false;
            if ((j.heuristicScore ?? 0) < minScore) return false;
            if (q && !`${j.title} ${j.companyName}`.toLowerCase().includes(q)) return false;
            return true;
        });
    }, [jobs, remoteOnly, minScore, search]);

    // Selection is always resolved by job.id, never by array position -- a virtualized
    // list reconciles/reuses row components by index, so anything derived through an
    // index (findIndex -> array lookup, or worse, a raw position) can point at a
    // different job than the one actually selected once rows get reused during scroll.
    const selectedJob = visibleJobs.find(j => j.id === selectedId) ?? null;

    const virtualizer = useVirtualizer({
        count: visibleJobs.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => ROW_HEIGHT,
        overscan: 10,
        getItemKey: index => visibleJobs[index].id, // id-stable keys, not position-based
    });

    useEffect(() => {
        if (!selectedJob) return;
        const idx = visibleJobs.findIndex(j => j.id === selectedJob.id);
        if (idx >= 0) virtualizer.scrollToIndex(idx, { align: 'auto' });
    }, [selectedJob, visibleJobs, virtualizer]);

    // Keep a valid selection when the filtered set shrinks (e.g. after a blacklist).
    useEffect(() => {
        if (visibleJobs.length === 0) {
            setSelectedId(null);
        } else if (!visibleJobs.some(j => j.id === selectedId)) {
            setSelectedId(visibleJobs[0].id);
        }
    }, [visibleJobs, selectedId]);

    const moveSelection = useCallback((delta: number) => {
        setSelectedId(prev => {
            const idx = visibleJobs.findIndex(j => j.id === prev);
            const next = Math.min(Math.max(idx + delta, 0), visibleJobs.length - 1);
            return visibleJobs[next]?.id ?? prev;
        });
    }, [visibleJobs]);

    const autoAdvance = useCallback(() => moveSelection(1), [moveSelection]);

    const updateJobStatus = useCallback((id: string, status: TriageJob['status']) => {
        setJobs(prev => prev.map(j => {
            if (j.id !== id) return j;
            setStats(s => ({
                ...s,
                remaining: j.status === 'NEW' && status !== 'NEW' ? Math.max(0, s.remaining - 1) : s.remaining,
                shortlisted: status === 'SHORTLIST' ? s.shortlisted + 1 : (j.status === 'SHORTLIST' ? s.shortlisted - 1 : s.shortlisted),
                appliedThisWeek: status === 'APPLIED' ? s.appliedThisWeek + 1 : s.appliedThisWeek,
            }));
            return { ...j, status };
        }));
    }, []);

    const syncStatus = useCallback(async (jobId: string, status: TriageJob['status']) => {
        try {
            await fetch(`/api/jobs/${jobId}/review`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status }),
            });
        } catch {
            // Best-effort -- the row already reflects the action locally; a failed
            // sync just means it'll show the same status again on next page load.
        }
    }, []);

    const handleAction = useCallback((status: 'SHORTLIST' | 'SKIP' | 'APPLIED') => {
        const job = selectedJob;
        if (!job) return;

        if (status === 'APPLIED') {
            window.open(job.applyUrl, '_blank', 'noopener,noreferrer');
        }

        updateJobStatus(job.id, status); // optimistic
        autoAdvance();
        void syncStatus(job.id, status);
    }, [selectedJob, updateJobStatus, autoAdvance, syncStatus]);

    // The detail pane's Apply link is a real <a target="_blank">, so the browser
    // already opens the tab (including for middle-click/cmd-click) -- this just
    // records the same APPLIED outcome without a redundant window.open.
    const handleApplyLinkClick = useCallback((job: TriageJob) => {
        updateJobStatus(job.id, 'APPLIED');
        autoAdvance();
        void syncStatus(job.id, 'APPLIED');
    }, [updateJobStatus, autoAdvance, syncStatus]);

    const handleBlacklist = useCallback(async () => {
        const job = selectedJob;
        if (!job) return;
        const { companyId, companyName } = job;

        setJobs(prev => prev.filter(j => j.companyId !== companyId)); // drop every job from this company

        try {
            await fetch(`/api/companies/${companyId}/blacklist`, { method: 'POST' });
        } catch {
            // Best-effort; worst case the company reappears on next ingest-filtered load.
        }
        void companyName;
    }, [selectedJob]);

    // On-click (or on-select) LLM scoring, debounced so fast j/k navigation doesn't
    // fire a burst of calls -- only the row the user actually settles on gets scored.
    useEffect(() => {
        if (!selectedJob || selectedJob.llmScore != null || !hasResume) return;
        setScoreError(null);
        const jobId = selectedJob.id;

        const timer = setTimeout(async () => {
            setScoringJobId(jobId);
            try {
                const res = await fetch(`/api/jobs/${jobId}/score`, { method: 'POST' });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Scoring failed');
                setJobs(prev => prev.map(j => j.id === jobId ? { ...j, llmScore: data.score, llmReason: data.reason } : j));
            } catch (err) {
                setScoreError(err instanceof Error ? err.message : 'Scoring failed');
            } finally {
                setScoringJobId(prev => (prev === jobId ? null : prev));
            }
        }, SCORE_FETCH_DELAY_MS);

        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedJob?.id, hasResume]);

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;

            switch (e.key) {
                case 'j': case 'ArrowDown': e.preventDefault(); moveSelection(1); break;
                case 'k': case 'ArrowUp': e.preventDefault(); moveSelection(-1); break;
                case 'o': e.preventDefault(); handleAction('APPLIED'); break;
                case 'a': e.preventDefault(); handleAction('SHORTLIST'); break;
                case 'x': e.preventDefault(); handleAction('SKIP'); break;
                case 'b': e.preventDefault(); handleBlacklist(); break;
            }
        }
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [moveSelection, handleAction, handleBlacklist]);

    const items = virtualizer.getVirtualItems();

    return (
        <div className="flex flex-col h-[calc(100vh-6rem)]">
            {/* Header strip */}
            <div className="grid grid-cols-4 gap-3 mb-4 shrink-0">
                <StatCard label="New Today" value={stats.newToday} />
                <StatCard label="Remaining" value={stats.remaining} highlight={stats.remaining > 0} />
                <StatCard label="Shortlisted" value={stats.shortlisted} />
                <StatCard label="Applied This Week" value={stats.appliedThisWeek} accent />
            </div>

            {!hasResume && (
                <div className="mb-4 px-4 py-2.5 rounded-lg bg-[#e4a820]/10 border border-[#e4a820]/20 text-[#e4a820] text-sm shrink-0">
                    No base resume on file -- heuristic ranking is using title signals only, and LLM scoring is disabled. Upload one on the Resumes page.
                </div>
            )}

            {/* Keywords -- controls what "Scan for new jobs" stores at all, not just what's shown */}
            <div className="flex items-center gap-2 mb-3 shrink-0">
                <label className="text-xs text-zinc-500 shrink-0" title="Comma-separated. Only job titles containing at least one of these get scanned into your list.">
                    Only scan titles containing:
                </label>
                <input
                    type="text" value={keywordsText}
                    onChange={e => { setKeywordsText(e.target.value); setKeywordsSaved(false); }}
                    placeholder="software engineer, swe, backend, intern"
                    className="input flex-1 py-1.5 px-3 text-sm"
                />
                <button
                    onClick={handleSaveKeywords}
                    disabled={savingKeywords}
                    className="btn-primary text-xs px-3 py-1.5 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                    {savingKeywords ? 'Saving...' : 'Save'}
                </button>
                {keywordsSaved && <span className="text-xs text-green-400 shrink-0">Saved -- Scan for new jobs to apply it</span>}
                {keywordsError && <span className="text-xs text-red-400 shrink-0">{keywordsError}</span>}
            </div>

            {/* Filters */}
            <div className="flex items-center gap-4 mb-4 shrink-0">
                <button
                    onClick={handleScan}
                    disabled={scanning}
                    className="btn-primary text-xs px-3 py-1.5 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    title="Scrape all companies for new postings, close ones that disappeared, then reload"
                >
                    {scanning ? 'Scanning...' : 'Scan for new jobs'}
                </button>
                <label className="flex items-center gap-2 text-sm text-zinc-400">
                    <input type="checkbox" checked={remoteOnly} onChange={e => setRemoteOnly(e.target.checked)} className="accent-[#e4a820]" />
                    Remote only
                </label>
                <label className="flex items-center gap-2 text-sm text-zinc-400">
                    Min score
                    <input
                        type="number" min={0} max={100} value={minScore}
                        onChange={e => setMinScore(Number(e.target.value) || 0)}
                        className="input w-16 py-1 px-2 text-xs"
                    />
                </label>
                <input
                    type="text" placeholder="Search title or company..." value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="input flex-1 py-1.5 px-3 text-sm"
                />
                <span className="text-xs text-zinc-600 whitespace-nowrap">{visibleJobs.length} shown</span>
            </div>

            {scanError && (
                <p className="text-xs text-red-400 mb-4 -mt-2 shrink-0">Scan failed: {scanError}</p>
            )}

            {/* List + detail pane */}
            <div className="flex-1 grid grid-cols-5 gap-4 min-h-0">
                <div ref={parentRef} className="col-span-2 overflow-y-auto rounded-xl border border-[#1a1a1a] bg-[#0a0a0a]">
                    {visibleJobs.length === 0 ? (
                        <p className="p-6 text-sm text-zinc-600 italic">No jobs match the current filters.</p>
                    ) : (
                        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                            {items.map(vItem => {
                                const job = visibleJobs[vItem.index];
                                const isSelected = job.id === selectedId;
                                return (
                                    <div
                                        key={vItem.key}
                                        onClick={() => setSelectedId(job.id)}
                                        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: vItem.size, transform: `translateY(${vItem.start}px)` }}
                                        className={`px-4 py-2.5 border-b border-[#111111] cursor-pointer transition-colors ${
                                            isSelected ? 'bg-[#e4a820]/5 border-l-2 border-l-[#e4a820]' : 'hover:bg-[#111111]'
                                        } ${job.status !== 'NEW' ? 'opacity-50' : ''}`}
                                    >
                                        <div className="flex justify-between items-start gap-2">
                                            <p className="text-sm font-medium text-white truncate">{job.title}</p>
                                            {job.heuristicScore != null && (
                                                <span className={`shrink-0 text-xs font-mono px-1.5 py-0.5 rounded ${scoreColor(job.heuristicScore)}`}>
                                                    {job.heuristicScore}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2 mt-0.5">
                                            <p className="text-xs text-zinc-500 truncate">{job.companyName}</p>
                                            {job.remote && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 shrink-0">Remote</span>}
                                            <span className={`text-[10px] shrink-0 ${job.hasRealPostedDate ? 'text-zinc-600' : 'text-zinc-700 italic'}`}>
                                                {dateLabel(job)}
                                            </span>
                                            {job.llmScore != null && (
                                                <span className="text-[10px] text-zinc-600 font-mono shrink-0">LLM {job.llmScore}</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Detail pane */}
                <div className="col-span-3 overflow-y-auto rounded-xl border border-[#1a1a1a] bg-[#0a0a0a] p-6">
                    {!selectedJob ? (
                        <p className="text-sm text-zinc-600 italic">Select a job to see details.</p>
                    ) : (
                        <div>
                            <div className="flex justify-between items-start gap-4 mb-1">
                                <h2 className="text-lg font-semibold text-white">{selectedJob.title}</h2>
                                <span className={`shrink-0 text-xs px-2 py-1 rounded-full font-medium ${
                                    selectedJob.status === 'APPLIED' ? 'bg-green-500/10 text-green-400' :
                                    selectedJob.status === 'SHORTLIST' ? 'bg-[#e4a820]/10 text-[#e4a820]' :
                                    selectedJob.status === 'SKIP' ? 'bg-zinc-800 text-zinc-500' :
                                    'bg-zinc-800 text-zinc-400'
                                }`}>{selectedJob.status}</span>
                            </div>
                            <p className="text-sm text-zinc-400">{selectedJob.companyName}</p>
                            <div className="flex items-center gap-3 mt-2 text-xs text-zinc-500">
                                {selectedJob.location && <span>{selectedJob.location}</span>}
                                {selectedJob.remote && <span className="text-blue-400">Remote</span>}
                                <span className={selectedJob.hasRealPostedDate ? '' : 'italic text-zinc-600'} title={selectedJob.hasRealPostedDate ? undefined : "This ATS doesn't report a posted date -- showing when we first saw it instead"}>
                                    {dateLabel(selectedJob)}
                                </span>
                            </div>

                            <div className="flex items-center gap-3 mt-4">
                                <a
                                    href={selectedJob.applyUrl} target="_blank" rel="noopener noreferrer"
                                    className="btn-primary text-sm px-4 py-2"
                                    onClick={() => handleApplyLinkClick(selectedJob)}
                                >
                                    Apply -&gt;
                                </a>
                                {selectedJob.heuristicScore != null && (
                                    <ScoreBadge label="Heuristic" score={selectedJob.heuristicScore} color={scoreColor(selectedJob.heuristicScore)} />
                                )}
                                {selectedJob.llmScore != null ? (
                                    <ScoreBadge label="LLM" score={selectedJob.llmScore} color={scoreColor(selectedJob.llmScore)} />
                                ) : scoringJobId === selectedJob.id ? (
                                    <span className="text-xs text-zinc-500 flex items-center gap-1.5">
                                        <span className="w-3 h-3 border border-[#e4a820] border-t-transparent rounded-full animate-spin inline-block" />
                                        Scoring...
                                    </span>
                                ) : !hasResume ? (
                                    <span className="text-xs text-zinc-600">Upload a resume to enable LLM scoring</span>
                                ) : null}
                            </div>

                            {scoreError && selectedJob.llmScore == null && (
                                <p className="text-xs text-red-400 mt-2">{scoreError}</p>
                            )}

                            {selectedJob.llmReason && (
                                <p className="text-sm text-zinc-400 italic mt-3 border-l-2 border-[#1a1a1a] pl-3">{selectedJob.llmReason}</p>
                            )}

                            <div className="mt-5 pt-5 border-t border-[#1a1a1a] text-sm text-zinc-300 leading-relaxed">
                                {selectedJob.descriptionHtml ? (
                                    <div className="job-desc" dangerouslySetInnerHTML={{ __html: selectedJob.descriptionHtml }} />
                                ) : (
                                    <p className="whitespace-pre-wrap">{selectedJob.descriptionText ?? 'No description available.'}</p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Shortcut hints */}
            <div className="flex items-center gap-4 mt-3 text-xs text-zinc-600 shrink-0">
                <span><kbd className="px-1.5 py-0.5 bg-[#111] rounded border border-[#1a1a1a]">j</kbd>/<kbd className="px-1.5 py-0.5 bg-[#111] rounded border border-[#1a1a1a]">k</kbd> move</span>
                <span><kbd className="px-1.5 py-0.5 bg-[#111] rounded border border-[#1a1a1a]">a</kbd> shortlist</span>
                <span><kbd className="px-1.5 py-0.5 bg-[#111] rounded border border-[#1a1a1a]">x</kbd> skip</span>
                <span><kbd className="px-1.5 py-0.5 bg-[#111] rounded border border-[#1a1a1a]">o</kbd> apply</span>
                <span><kbd className="px-1.5 py-0.5 bg-[#111] rounded border border-[#1a1a1a]">b</kbd> blacklist company</span>
            </div>
        </div>
    );
}

function StatCard({ label, value, highlight = false, accent = false }: { label: string; value: number; highlight?: boolean; accent?: boolean }) {
    return (
        <div className={`rounded-xl border p-3 ${highlight ? 'border-[#e4a820]/30 bg-[#e4a820]/5' : 'border-[#1a1a1a] bg-[#0f0f0f]'}`}>
            <p className="text-xs text-zinc-500 font-medium mb-1">{label}</p>
            <p className={`text-xl font-bold tracking-tight ${accent ? 'text-[#e4a820]' : highlight ? 'text-[#e4a820]' : 'text-white'}`}>{value}</p>
        </div>
    );
}
