'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { formatDistanceToNow } from 'date-fns';
import { ROLE_LABELS, REGION_LABELS, type Level, type Region, type Role } from '@/lib/filter/classify';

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
    role?: Role;
    level?: Level;
    regions?: Region[];
    salaryMin?: number | null;
    salaryMax?: number | null;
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
    /** Unused since the CS-role classifier replaced the keyword box; kept for callers. */
    initialKeywords?: string[];
}

type Tab = 'all' | 'local' | 'shortlist';
type LevelFilter = 'entry' | 'any' | 'intern';
type Sort = 'match' | 'newest' | 'pay';

interface Filters {
    level: LevelFilter;
    roles: Role[];
    regions: Region[];
    postedDays: number; // 0 = any (the page loads the last 30 days)
    minPay: number; // 0 = any, -1 = must list a salary
    sort: Sort;
}

const DEFAULT_FILTERS: Filters = { level: 'entry', roles: [], regions: [], postedDays: 0, minPay: 0, sort: 'match' };
const FILTERS_KEY = 'aa.triage.filters.v1';

const ROW_HEIGHT = 84;
const SCORE_FETCH_DELAY_MS = 400; // debounce so fast j/k scrolling doesn't burst-fire LLM calls
const WHERE_OPTIONS: Region[] = ['remote', 'bayarea', 'sacramento', 'california'];

// Places to look for 209 jobs that our job sources (mostly tech-company job boards) don't cover.
const LOCAL_SEARCHES: Array<{ name: string; url: string; note: string }> = [
    { name: 'Indeed: tech jobs within 25 mi of Modesto', url: 'https://www.indeed.com/jobs?q=software+OR+developer+OR+%22IT+analyst%22+OR+programmer&l=Modesto%2C+CA&radius=25', note: 'Widest local coverage' },
    { name: 'LinkedIn: software jobs near Modesto', url: 'https://www.linkedin.com/jobs/search/?keywords=software&location=Modesto%2C%20California&distance=25', note: 'Sign in for the best results' },
    { name: 'Stanislaus County jobs', url: 'https://www.google.com/search?q=Stanislaus+County+jobs+information+technology', note: 'IT analyst, programmer analyst' },
    { name: 'City of Modesto jobs', url: 'https://www.google.com/search?q=City+of+Modesto+jobs+information+technology', note: 'IT and GIS roles' },
    { name: 'E. & J. Gallo Winery careers', url: 'https://www.google.com/search?q=E.+%26+J.+Gallo+Winery+careers+IT+Modesto', note: 'Large IT team in Modesto' },
    { name: 'Save Mart careers', url: 'https://www.google.com/search?q=Save+Mart+careers+IT+Modesto', note: 'Headquartered in Modesto' },
    { name: 'Modesto Irrigation District jobs', url: 'https://www.google.com/search?q=Modesto+Irrigation+District+jobs+IT', note: 'Utility IT and SCADA' },
    { name: 'UC Merced jobs', url: 'https://www.google.com/search?q=UC+Merced+jobs+IT+software', note: 'University IT and research software' },
    { name: 'Stanislaus State jobs', url: 'https://www.google.com/search?q=Stanislaus+State+jobs+IT', note: 'Turlock campus IT' },
];

function loadFilters(): Filters {
    try {
        const raw = typeof window !== 'undefined' ? window.localStorage.getItem(FILTERS_KEY) : null;
        return raw ? { ...DEFAULT_FILTERS, ...JSON.parse(raw) } : DEFAULT_FILTERS;
    } catch {
        return DEFAULT_FILTERS;
    }
}

/** "posted 3d ago" for a real ATS-reported date, "~seen 3d ago" when it's a firstSeenAt fallback. */
function dateLabel(job: Pick<TriageJob, 'postedAt' | 'firstSeenAt' | 'hasRealPostedDate'>): string {
    const date = new Date(job.postedAt ?? job.firstSeenAt);
    const distance = formatDistanceToNow(date, { addSuffix: true });
    return job.hasRealPostedDate ? `posted ${distance}` : `~seen ${distance}`;
}

const postedTime = (j: TriageJob) => new Date(j.postedAt ?? j.firstSeenAt).getTime();
const matchScore = (j: TriageJob) => j.llmScore ?? j.heuristicScore ?? 0;

function payLabel(j: TriageJob): string | null {
    if (j.salaryMin == null || j.salaryMax == null) return null;
    const k = (n: number) => `$${Math.round(n / 1000)}K`;
    return j.salaryMin === j.salaryMax ? k(j.salaryMin) : `${k(j.salaryMin)}–${k(j.salaryMax)}`;
}

function scoreColor(score: number): string {
    if (score >= 70) return 'bg-green-500/10 text-green-400 border border-green-500/20';
    if (score >= 45) return 'bg-[#e4a820]/10 text-[#e4a820] border border-[#e4a820]/20';
    return 'bg-zinc-800 text-zinc-400 border border-zinc-700';
}

function Tag({ children, tone = 'zinc' }: { children: React.ReactNode; tone?: 'zinc' | 'green' | 'blue' | 'purple' | 'gold' }) {
    const tones = {
        zinc: 'bg-zinc-800/80 text-zinc-300 border-zinc-700/60',
        green: 'bg-green-500/10 text-green-400 border-green-500/20',
        blue: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
        purple: 'bg-purple-500/10 text-purple-300 border-purple-500/20',
        gold: 'bg-[#e4a820]/10 text-[#e4a820] border-[#e4a820]/20',
    };
    return <span className={`text-[11px] px-1.5 py-0.5 rounded border whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

function Chip({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
    return (
        <button
            type="button" onClick={onClick} title={title} aria-pressed={active}
            className={`text-xs px-2.5 py-1 rounded-full border transition-colors whitespace-nowrap ${
                active ? 'bg-[#e4a820]/15 border-[#e4a820]/60 text-[#e4a820]' : 'border-[#262626] text-zinc-400 hover:border-[#3a3a3a] hover:text-zinc-200'
            }`}
        >
            {children}
        </button>
    );
}

function Select<T extends string | number>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: Array<[T, string]> }) {
    return (
        <label className="flex items-center gap-1.5 text-xs text-zinc-500">
            {label}
            <select
                value={String(value)}
                onChange={e => {
                    const opt = options.find(([v]) => String(v) === e.target.value);
                    if (opt) onChange(opt[0]);
                }}
                className="bg-[#0f0f0f] border border-[#262626] rounded-md px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:border-[#e4a820]/60"
            >
                {options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
            </select>
        </label>
    );
}

export default function TriageInterface({ initialJobs, stats: initialStats, hasResume }: TriageInterfaceProps) {
    const [jobs, setJobs] = useState<TriageJob[]>(initialJobs);
    const [selectedId, setSelectedId] = useState<string | null>(null); // picked from the sorted list below
    const [stats, setStats] = useState<TriageStats>(initialStats);
    const [tab, setTab] = useState<Tab>('all');
    const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
    const [filtersLoaded, setFiltersLoaded] = useState(false);
    const [roleMenuOpen, setRoleMenuOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [scoringJobId, setScoringJobId] = useState<string | null>(null);
    const [scoreError, setScoreError] = useState<string | null>(null);
    const [scanning, setScanning] = useState(false);
    const [scanError, setScanError] = useState<string | null>(null);

    const parentRef = useRef<HTMLDivElement>(null);
    const roleMenuRef = useRef<HTMLDivElement>(null);

    // Filters persist between visits. Loaded after mount so server and client render the same HTML.
    useEffect(() => { setFilters(loadFilters()); setFiltersLoaded(true); }, []);
    useEffect(() => {
        if (filtersLoaded) window.localStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
    }, [filters, filtersLoaded]);
    const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters(f => ({ ...f, [key]: value }));
    const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

    useEffect(() => {
        if (!roleMenuOpen) return;
        const close = (e: MouseEvent) => { if (!roleMenuRef.current?.contains(e.target as Node)) setRoleMenuOpen(false); };
        window.addEventListener('mousedown', close);
        return () => window.removeEventListener('mousedown', close);
    }, [roleMenuOpen]);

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

    const isLocal = (j: TriageJob) => (j.regions ?? []).includes('modesto209');
    const rolesPresent = useMemo(() => {
        const seen = new Set(jobs.map(j => j.role ?? 'swe'));
        return (Object.keys(ROLE_LABELS) as Role[]).filter(r => seen.has(r));
    }, [jobs]);

    // Every filter except the tab itself, so tab counts match what each tab will show.
    const passesFilters = useCallback((j: TriageJob, forTab: Tab) => {
        const q = search.trim().toLowerCase();
        const cutoff = filters.postedDays ? Date.now() - filters.postedDays * 86_400_000 : 0;
        const level = j.level ?? 'unspecified';
        if (filters.level === 'entry' && level === 'intern') return false;
        if (filters.level === 'intern' && level !== 'intern') return false;
        if (filters.roles.length && !filters.roles.includes(j.role ?? 'swe')) return false;
        if (forTab !== 'local' && filters.regions.length && !filters.regions.some(r => (j.regions ?? []).includes(r))) return false;
        if (cutoff && postedTime(j) < cutoff) return false;
        if (filters.minPay === -1 && j.salaryMax == null) return false;
        if (filters.minPay > 0 && (j.salaryMax ?? 0) < filters.minPay) return false;
        if (q && !`${j.title} ${j.companyName} ${j.location ?? ''}`.toLowerCase().includes(q)) return false;
        return true;
    }, [filters, search]);

    const inTab = (j: TriageJob, t: Tab) => (t === 'local' ? isLocal(j) : t === 'shortlist' ? j.status === 'SHORTLIST' : true);
    const tabCounts = useMemo(() => {
        const c: Record<Tab, number> = { all: 0, local: 0, shortlist: 0 };
        for (const j of jobs) for (const t of ['all', 'local', 'shortlist'] as Tab[]) if (inTab(j, t) && passesFilters(j, t)) c[t]++;
        return c;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jobs, passesFilters]);

    const visibleJobs = useMemo(() => {
        const list = jobs.filter(j => inTab(j, tab) && passesFilters(j, tab));
        const sorters: Record<Sort, (a: TriageJob, b: TriageJob) => number> = {
            match: (a, b) => matchScore(b) - matchScore(a) || postedTime(b) - postedTime(a),
            newest: (a, b) => postedTime(b) - postedTime(a),
            pay: (a, b) => (b.salaryMax ?? -1) - (a.salaryMax ?? -1) || matchScore(b) - matchScore(a),
        };
        return list.sort(sorters[filters.sort]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jobs, tab, filters.sort, passesFilters]);

    const filtersActive = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS) || search !== '';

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

    useEffect(() => { setSelectedId(null); }, [tab, filters.sort]);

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
        const { companyId } = job;

        setJobs(prev => prev.filter(j => j.companyId !== companyId)); // drop every job from this company

        try {
            await fetch(`/api/companies/${companyId}/blacklist`, { method: 'POST' });
        } catch {
            // Best-effort; worst case the company reappears on next ingest-filtered load.
        }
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
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            switch (e.key) {
                case 'j': case 'ArrowDown': e.preventDefault(); moveSelection(1); break;
                case 'k': case 'ArrowUp': e.preventDefault(); moveSelection(-1); break;
                case 'o': e.preventDefault(); handleAction('APPLIED'); break;
                case 'a': e.preventDefault(); handleAction('SHORTLIST'); break;
                case 'x': e.preventDefault(); handleAction('SKIP'); break;
                case 'b': e.preventDefault(); handleBlacklist(); break;
                case '/': e.preventDefault(); document.getElementById('job-search')?.focus(); break;
            }
        }
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [moveSelection, handleAction, handleBlacklist]);

    const items = virtualizer.getVirtualItems();
    const localEmployers = useMemo(() => {
        const counts = new Map<string, number>();
        for (const j of jobs) if (isLocal(j)) counts.set(j.companyName, (counts.get(j.companyName) ?? 0) + 1);
        return [...counts.entries()].sort((a, b) => b[1] - a[1]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jobs]);

    const TABS: Array<[Tab, string, number]> = [
        ['all', 'CS Jobs', tabCounts.all],
        ['local', 'Modesto / 209', tabCounts.local],
        ['shortlist', 'Shortlist', tabCounts.shortlist],
    ];

    return (
        <div className="flex flex-col h-[calc(100vh-6rem)]">
            {/* Tabs + scan */}
            <div className="flex items-end justify-between border-b border-[#1a1a1a] mb-3 shrink-0">
                <div className="flex gap-1" role="tablist">
                    {TABS.map(([key, label, count]) => (
                        <button
                            key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                            className={`px-4 py-2 text-sm -mb-px border-b-2 transition-colors ${
                                tab === key ? 'border-[#e4a820] text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
                            }`}
                        >
                            {label} <span className={`ml-1 text-xs ${tab === key ? 'text-[#e4a820]' : 'text-zinc-600'}`}>{count}</span>
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-4 pb-2 text-xs text-zinc-500">
                    <span><span className="text-white font-medium">{stats.newToday}</span> new today</span>
                    <span><span className="text-[#e4a820] font-medium">{stats.appliedThisWeek}</span> applied this week</span>
                    <button
                        onClick={handleScan} disabled={scanning}
                        className="btn-primary text-xs px-3 py-1.5"
                        title="Check every company for new postings and close ones that disappeared"
                    >
                        {scanning ? 'Scanning…' : 'Scan for new jobs'}
                    </button>
                </div>
            </div>

            {scanError && <p className="text-xs text-red-400 mb-2 shrink-0">Scan failed: {scanError}</p>}
            {!hasResume && (
                <p className="mb-3 text-xs text-[#e4a820] shrink-0">
                    Upload a resume on the Resumes page to rank jobs by how well they fit you.
                </p>
            )}

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3 shrink-0">
                <input
                    id="job-search" type="text" placeholder="Search title, company or city  ( / )" value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="input w-72 py-1.5 px-3 text-sm"
                />
                <div className="flex items-center gap-1">
                    <Chip active={filters.level === 'entry'} onClick={() => setFilter('level', 'entry')} title="New grad, entry level and roles with no level listed">New grad & entry</Chip>
                    <Chip active={filters.level === 'intern'} onClick={() => setFilter('level', 'intern')}>Internships</Chip>
                    <Chip active={filters.level === 'any'} onClick={() => setFilter('level', 'any')}>Any level</Chip>
                </div>
                <div className="relative" ref={roleMenuRef}>
                    <Chip active={filters.roles.length > 0} onClick={() => setRoleMenuOpen(o => !o)}>
                        Role{filters.roles.length ? `: ${filters.roles.length === 1 ? ROLE_LABELS[filters.roles[0]] : `${filters.roles.length} selected`}` : ': all'} ▾
                    </Chip>
                    {roleMenuOpen && (
                        <div className="absolute z-20 mt-2 w-52 rounded-lg border border-[#262626] bg-[#0f0f0f] p-2 shadow-xl">
                            {rolesPresent.map(r => (
                                <label key={r} className="flex items-center gap-2 px-2 py-1 rounded text-sm text-zinc-300 hover:bg-[#1a1a1a] cursor-pointer">
                                    <input type="checkbox" className="accent-[#e4a820]" checked={filters.roles.includes(r)} onChange={() => setFilter('roles', toggleIn(filters.roles, r))} />
                                    {ROLE_LABELS[r]}
                                </label>
                            ))}
                            {filters.roles.length > 0 && (
                                <button className="mt-1 w-full text-xs text-zinc-500 hover:text-zinc-300" onClick={() => setFilter('roles', [])}>Clear</button>
                            )}
                        </div>
                    )}
                </div>
                {tab !== 'local' && (
                    <div className="flex items-center gap-1">
                        {WHERE_OPTIONS.map(r => (
                            <Chip key={r} active={filters.regions.includes(r)} onClick={() => setFilter('regions', toggleIn(filters.regions, r))}>{REGION_LABELS[r]}</Chip>
                        ))}
                    </div>
                )}
                <Select label="Posted" value={filters.postedDays} onChange={v => setFilter('postedDays', v)}
                    options={[[0, 'Last 30 days'], [1, 'Last 24 hours'], [3, 'Last 3 days'], [7, 'Last week'], [14, 'Last 2 weeks']]} />
                <Select label="Pay" value={filters.minPay} onChange={v => setFilter('minPay', v)}
                    options={[[0, 'Any'], [-1, 'Lists salary'], [80000, '$80K+'], [100000, '$100K+'], [120000, '$120K+'], [150000, '$150K+']]} />
                <Select label="Sort" value={filters.sort} onChange={v => setFilter('sort', v)}
                    options={[['match', 'Best match'], ['newest', 'Newest'], ['pay', 'Highest pay']]} />
                <span className="text-xs text-zinc-500 ml-auto">{visibleJobs.length} jobs</span>
                {filtersActive && (
                    <button className="text-xs text-zinc-500 underline hover:text-zinc-300" onClick={() => { setFilters(DEFAULT_FILTERS); setSearch(''); }}>Reset</button>
                )}
            </div>

            {tab === 'local' && (
                <div className="mb-3 rounded-xl border border-[#1a1a1a] bg-[#0a0a0a] p-4 shrink-0">
                    {localEmployers.length > 0 && (
                        <div className="mb-3">
                            <p className="text-xs uppercase tracking-wider text-zinc-500 mb-2">Hiring in the 209</p>
                            <div className="flex flex-wrap gap-2">
                                {localEmployers.map(([name, n]) => <Tag key={name} tone="gold">{name} · {n}</Tag>)}
                            </div>
                        </div>
                    )}
                    <p className="text-xs uppercase tracking-wider text-zinc-500 mb-2">
                        {localEmployers.length ? 'More places to look' : 'No CS jobs from our sources in the 209 right now. Check these:'}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                        {LOCAL_SEARCHES.map(s => (
                            <a key={s.name} href={s.url} target="_blank" rel="noopener noreferrer"
                                className="rounded-lg border border-[#1a1a1a] px-3 py-2 hover:border-[#e4a820]/40 hover:bg-[#111]">
                                <p className="text-sm text-zinc-200">{s.name}</p>
                                <p className="text-xs text-zinc-500">{s.note}</p>
                            </a>
                        ))}
                    </div>
                </div>
            )}

            {/* List + detail pane */}
            <div className={`flex-1 grid grid-cols-5 gap-4 min-h-0 ${tab === 'local' && visibleJobs.length === 0 ? 'hidden' : ''}`}>
                <div ref={parentRef} className="col-span-2 overflow-y-auto rounded-xl border border-[#1a1a1a] bg-[#0a0a0a]">
                    {visibleJobs.length === 0 ? (
                        <div className="p-6 text-sm text-zinc-500">
                            <p>No jobs match these filters.</p>
                            {filtersActive && (
                                <button className="mt-2 text-[#e4a820] underline" onClick={() => { setFilters(DEFAULT_FILTERS); setSearch(''); }}>Reset filters</button>
                            )}
                        </div>
                    ) : (
                        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                            {items.map(vItem => {
                                const job = visibleJobs[vItem.index];
                                const isSelected = job.id === selectedId;
                                const pay = payLabel(job);
                                return (
                                    <div
                                        key={vItem.key}
                                        onClick={() => setSelectedId(job.id)}
                                        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: vItem.size, transform: `translateY(${vItem.start}px)` }}
                                        className={`px-4 py-2.5 border-b border-[#141414] cursor-pointer transition-colors ${
                                            isSelected ? 'bg-[#e4a820]/5 border-l-2 border-l-[#e4a820]' : 'hover:bg-[#111111]'
                                        } ${job.status === 'SKIP' || job.status === 'APPLIED' ? 'opacity-40' : ''}`}
                                    >
                                        <div className="flex justify-between items-start gap-2">
                                            <p className="text-sm font-medium text-white truncate">{job.title}</p>
                                            {job.status === 'SHORTLIST' && <span className="text-[#e4a820] text-xs shrink-0" title="Shortlisted">★</span>}
                                        </div>
                                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                                            {job.companyName}{job.location ? <span className="text-zinc-500"> · {job.location}</span> : null}
                                        </p>
                                        <div className="flex items-center gap-1.5 mt-1.5 overflow-hidden">
                                            {job.level === 'newgrad' && <Tag tone="green">New grad</Tag>}
                                            {job.level === 'intern' && <Tag tone="purple">Intern</Tag>}
                                            {job.remote && <Tag tone="blue">Remote</Tag>}
                                            {pay && <Tag tone="gold">{pay}</Tag>}
                                            <span className={`text-[11px] whitespace-nowrap ${job.hasRealPostedDate ? 'text-zinc-500' : 'text-zinc-600 italic'}`}>{dateLabel(job)}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Detail pane */}
                <div className="col-span-3 overflow-y-auto rounded-xl border border-[#1a1a1a] bg-[#0a0a0a]">
                    {!selectedJob ? (
                        <p className="p-6 text-sm text-zinc-600 italic">Select a job to see details.</p>
                    ) : (
                        <div>
                            <div className="sticky top-0 z-10 bg-[#0a0a0a]/95 backdrop-blur border-b border-[#1a1a1a] p-6 pb-4">
                                <h2 className="text-lg font-semibold text-white">{selectedJob.title}</h2>
                                <p className="text-sm text-zinc-300 mt-0.5">{selectedJob.companyName}</p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                    {selectedJob.location && <span className="text-xs text-zinc-400 mr-1">{selectedJob.location}</span>}
                                    {selectedJob.level === 'newgrad' && <Tag tone="green">New grad</Tag>}
                                    {selectedJob.level === 'intern' && <Tag tone="purple">Intern</Tag>}
                                    {selectedJob.role && <Tag>{ROLE_LABELS[selectedJob.role]}</Tag>}
                                    {selectedJob.remote && <Tag tone="blue">Remote</Tag>}
                                    {payLabel(selectedJob) && <Tag tone="gold">{payLabel(selectedJob)}</Tag>}
                                    <span className={`text-xs ml-1 ${selectedJob.hasRealPostedDate ? 'text-zinc-500' : 'italic text-zinc-600'}`}
                                        title={selectedJob.hasRealPostedDate ? undefined : "This job board doesn't report a posted date; showing when we first saw it"}>
                                        {dateLabel(selectedJob)}
                                    </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 mt-4">
                                    <a
                                        href={selectedJob.applyUrl} target="_blank" rel="noopener noreferrer"
                                        className="btn-primary text-sm px-5 py-2"
                                        onClick={() => handleApplyLinkClick(selectedJob)}
                                    >
                                        Apply
                                    </a>
                                    <button onClick={() => handleAction('SHORTLIST')} className="text-sm px-3 py-2 rounded-lg border border-[#262626] text-zinc-300 hover:border-[#e4a820]/50" title="Shortlist (a)">
                                        {selectedJob.status === 'SHORTLIST' ? '★ Shortlisted' : '☆ Shortlist'}
                                    </button>
                                    <button onClick={() => handleAction('SKIP')} className="text-sm px-3 py-2 rounded-lg border border-[#262626] text-zinc-400 hover:border-zinc-500" title="Not interested (x)">
                                        Not interested
                                    </button>
                                    <button onClick={handleBlacklist} className="text-sm px-3 py-2 rounded-lg text-zinc-500 hover:text-red-400" title="Hide every job from this company (b)">
                                        Hide company
                                    </button>
                                    <div className="ml-auto flex items-center gap-2">
                                        {selectedJob.llmScore != null ? (
                                            <span className={`text-xs px-2 py-1 rounded-full font-mono ${scoreColor(selectedJob.llmScore)}`} title="AI fit score against your resume">Fit {selectedJob.llmScore}</span>
                                        ) : scoringJobId === selectedJob.id ? (
                                            <span className="text-xs text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-3 h-3 border border-[#e4a820] border-t-transparent rounded-full animate-spin inline-block" />
                                                Scoring fit…
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                                {scoreError && selectedJob.llmScore == null && <p className="text-xs text-red-400 mt-2">{scoreError}</p>}
                                {selectedJob.llmReason && <p className="text-sm text-zinc-400 italic mt-3 border-l-2 border-[#262626] pl-3">{selectedJob.llmReason}</p>}
                            </div>

                            <div className="p-6 pt-5 text-sm text-zinc-300 leading-relaxed">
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
                {[['j/k', 'move'], ['o', 'apply'], ['a', 'shortlist'], ['x', 'not interested'], ['b', 'hide company'], ['/', 'search']].map(([k, l]) => (
                    <span key={k}><kbd className="px-1.5 py-0.5 bg-[#111] rounded border border-[#1a1a1a]">{k}</kbd> {l}</span>
                ))}
            </div>
        </div>
    );
}
