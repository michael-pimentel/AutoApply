'use client';

/**
 * The app's frame: title bar, activity bar, tabs and status bar. It stays mounted while you
 * move between pages, so the job list, its filters and any open application forms survive.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { QueueJob } from '@/lib/queue/today';
import type { TrackerRow } from '@/lib/queue/tracker';
import { MAX_OPEN, SEARCHES, WorkbenchContext, cx, jobIdOf, type Openable, type Status, type Tab, type Workbench as Api } from './context';
import { Icon, type IconName } from './icons';
import FormTab from './FormTab';
import Palette, { type Command } from './Palette';

const VIEWS: Array<{ href: string; label: string; icon: IconName }> = [
    { href: '/today', label: 'Jobs', icon: 'jobs' },
    { href: '/applied', label: 'Applications', icon: 'applications' },
    { href: '/resumes', label: 'Resumes', icon: 'resumes' },
    { href: '/profile', label: 'Profile', icon: 'profile' },
    { href: '/settings', label: 'Settings', icon: 'settings' },
];

/** What the job-site shortcuts search for until you change it on the start page. */
const SEARCH_WHAT = 'software engineer intern OR new grad';
const SEARCH_WHERE = 'California';

async function api<T>(url: string, body?: object, method = body ? 'POST' : 'GET'): Promise<T> {
    const res = await fetch(url, body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
    return data;
}

export default function Workbench({ children }: { children: React.ReactNode }) {
    const path = usePathname();
    const router = useRouter();
    const [jobs, setJobs] = useState<QueueJob[] | null>(null);
    const [jobsError, setJobsError] = useState<string | null>(null);
    const [rows, setRows] = useState<TrackerRow[] | null>(null);
    const [status, setStatus] = useState<Status | null>(null);
    const [tabs, setTabs] = useState<Tab[]>([]);
    const [activeTab, setActiveTab] = useState<string | null>(null);
    const [sidebar, setSidebar] = useState(true);
    const [palette, setPalette] = useState(false);
    const [q, setQ] = useState('');
    const [focusAsk, setFocusAsk] = useState<Api['focusAsk']>({ what: 'address', n: 0 });
    const closed = useRef<Tab[]>([]);
    const tabCount = useRef(0);
    const actions = useRef<{ fill: (t: Tab) => void; add: (t: Tab) => void }>({ fill: () => {}, add: () => {} });
    const tabsNow = useRef<Tab[]>([]);
    useEffect(() => { tabsNow.current = tabs; }, [tabs]);
    const [order, setOrder] = useState<string[]>([]);
    const [toast, setToast] = useState<{ id: number; text: string; undo?: () => void; action?: string } | null>(null);
    const toastId = useRef(0);

    const notify = useCallback((text: string, undo?: () => void, action?: string) => setToast({ id: ++toastId.current, text, undo, action }), []);
    useEffect(() => {
        if (!toast) return;
        const t = setTimeout(() => setToast(null), 7000);
        return () => clearTimeout(t);
    }, [toast]);
    const failed = useCallback((e: unknown) => notify(`That didn’t work: ${e instanceof Error ? e.message : e}`), [notify]);

    const loadJobs = useCallback(async () => {
        try { setJobs((await api<{ jobs: QueueJob[] }>('/api/queue')).jobs); setJobsError(null); }
        catch (e) { setJobsError(e instanceof Error ? e.message : String(e)); }
    }, []);
    const refreshRows = useCallback(async () => {
        try { setRows((await api<{ applications: TrackerRow[] }>('/api/tracker')).applications); } catch { /* next poll */ }
    }, []);
    useEffect(() => { void loadJobs(); void refreshRows(); }, [loadJobs, refreshRows]);

    // Status bar numbers, and a fresh list as soon as a job pull finishes.
    const pulling = !!status?.pull.pulling;
    const wasPulling = useRef(false);
    useEffect(() => {
        const load = () => api<Status>('/api/status').then(setStatus).catch(() => {});
        void load();
        const t = setInterval(load, pulling ? 3000 : 15_000);
        return () => clearInterval(t);
    }, [pulling]);
    useEffect(() => {
        if (wasPulling.current && !pulling) void loadJobs();
        wasPulling.current = pulling;
    }, [pulling, loadJobs]);

    // Application progress: often while a form is filling in, otherwise now and then.
    const filling = !!rows?.some(r => r.status === 'OPENING' || r.status === 'FILLING');
    const openForms = tabs.some(t => t.fill);
    useEffect(() => {
        const t = setInterval(refreshRows, filling ? 1500 : openForms ? 4000 : 30_000);
        return () => clearInterval(t);
    }, [filling, openForms, refreshRows]);

    // Announce a submission once, when a form that was waiting turns into "applied".
    const before = useRef(new Map<string, string>());
    useEffect(() => {
        if (!rows) return;
        for (const r of rows) {
            const was = before.current.get(r.id);
            if (r.status === 'SUBMITTED' && was && was !== 'SUBMITTED') {
                notify(`Applied to ${r.company}`);
                void api<Status>('/api/status').then(setStatus).catch(() => {});
            }
        }
        before.current = new Map(rows.map(r => [r.id, r.status]));
    }, [rows, notify]);

    useEffect(() => {
        const d = window.desktop;
        if (!d) return;
        const off = [
            d.onTab(({ id, ...s }) => setTabs(ts => ts.map(t => (t.id === id ? { ...t, error: undefined, ...s } : t)))),
            d.onTabOpened(({ id, url, background, from }) => {
                const tab: Tab = { id, label: new URL(url).hostname.replace(/^www\./, ''), company: '', applyUrl: url, fill: false, isJob: false };
                setTabs(ts => { const i = ts.findIndex(t => t.id === from); return i < 0 ? [...ts, tab] : [...ts.slice(0, i + 1), tab, ...ts.slice(i + 1)]; });
                if (!background) setActiveTab(id);
            }),
            d.onNotice(n => notify(n.text, n.file ? () => void d.showFile(n.file!) : undefined, n.file ? 'Show in folder' : undefined)),
            d.onPageAction(({ id, action }) => { const t = tabsNow.current.find(x => x.id === id); if (t) actions.current[action](t); }),
        ];
        return () => off.forEach(f => f());
    }, [notify]);

    const external = useCallback((url: string) => { if (window.desktop) void window.desktop.openExternal(url).catch(failed); else window.open(url, '_blank', 'noreferrer'); }, [failed]);

    const openJobs = useCallback(async (list: Openable[]) => {
        const batch = list.slice(0, MAX_OPEN);
        const d = window.desktop;
        try {
            const fresh = batch.filter(j => !tabs.some(t => t.id === j.id));
            if (d) {
                for (const j of fresh) await d.openTab(j.id, { url: j.applyUrl, fill: true });
                setTabs(ts => [...ts, ...fresh.filter(j => !ts.some(t => t.id === j.id)).map(j => ({ id: j.id, label: j.title, company: j.company, applyUrl: j.applyUrl, fill: true, isJob: true }))]);
                if (batch[0]) setActiveTab(batch[0].id);
            }
            const toFill = fresh.map(j => j.id);
            if (toFill.length) { await api('/api/queue/open', { jobIds: toFill }); await refreshRows(); }
            if (list.length > MAX_OPEN) notify(`Opened the first ${MAX_OPEN}. Finish those, then open more.`);
        } catch (e) { failed(e); }
    }, [tabs, refreshRows, notify, failed]);

    const refill = useCallback(async (t: Tab) => {
        try {
            if (t.isJob) await window.desktop?.openTab(t.id, { fill: true });
            else if (t.jobId) await window.desktop?.fillTab(t.id, t.jobId);
            setTabs(ts => ts.map(x => (x.id === t.id ? { ...x, fill: true } : x)));
            await api('/api/queue/open', { jobIds: [jobIdOf(t)] });
            await refreshRows();
        } catch (e) { failed(e); }
    }, [refreshRows, failed]);

    const openPosting = useCallback((t: Tab) => {
        void window.desktop?.openTab(t.id, { url: t.applyUrl }).catch(failed);
        setTabs(ts => ts.map(x => (x.id === t.id ? { ...x, fill: false } : x)));
    }, [failed]);

    const browse = useCallback((url?: string) => {
        const d = window.desktop;
        const id = `web-${++tabCount.current}`;
        if (!d) { if (url) window.open(url, '_blank', 'noreferrer'); return; }
        setTabs(ts => [...ts, { id, label: 'New tab', company: '', applyUrl: url ?? '', fill: false, isJob: false }]);
        setActiveTab(id);
        if (url) void d.openTab(id, { url }).catch(failed);
    }, [failed]);

    const goTo = useCallback((t: Tab, text: string) => {
        const d = window.desktop;
        if (!d || !text.trim()) return;
        // A start page has no web view yet; give it one, then let the address bar decide where to go.
        void (t.url || t.applyUrl ? Promise.resolve() : d.openTab(t.id, { url: 'https://www.google.com/generate_204' })).then(() => d.nav(t.id, 'go', text)).catch(failed);
        setTabs(ts => ts.map(x => (x.id === t.id && !x.applyUrl ? { ...x, applyUrl: 'about:' } : x)));
    }, [failed]);

    /** Fills in whatever form a tab is showing, without leaving the page. */
    const fillPage = useCallback(async (t: Tab) => {
        const d = window.desktop;
        if (!d) return;
        try {
            let jobId = jobIdOf(t);
            if (!jobId) {
                const page = await d.readTab(t.id);
                if (!page) return notify('There’s no page here to fill in.');
                jobId = (await api<{ id: string }>('/api/queue/capture', { page, one: true })).id;
            }
            await d.fillTab(t.id, jobId);
            setTabs(ts => ts.map(x => (x.id === t.id ? { ...x, fill: true, ...(x.isJob ? {} : { jobId }) } : x)));
            await api('/api/queue/open', { jobIds: [jobId] });
            await refreshRows();
        } catch (e) { failed(e); }
    }, [notify, refreshRows, failed]);

    const addJobs = useCallback(async (t: Tab) => {
        try {
            const page = await window.desktop?.readTab(t.id);
            if (!page) return;
            const r = await api<{ found: number; added: number; known: number; skipped: number }>('/api/queue/capture', { page });
            if (!r.found) return notify('No jobs found on this page. Run a search there first, and scroll down so the list loads.');
            notify([`Added ${r.added} job${r.added === 1 ? '' : 's'}`, r.known && `${r.known} you already had`, r.skipped && `${r.skipped} left out (senior or outside the US)`].filter(Boolean).join(', ') + '.');
            if (r.added) void loadJobs();
        } catch (e) { failed(e); }
    }, [notify, loadJobs, failed]);

    const addPage = useCallback(async (t: Tab) => {
        try {
            const page = await window.desktop?.readTab(t.id);
            if (!page) return;
            const r = await api<{ id: string; title: string; known?: boolean }>('/api/queue/capture', { page, one: true });
            await api('/api/queue/save', { jobIds: [r.id] });
            await refreshRows();
            notify(`Saved “${r.title}” under Applications.`);
        } catch (e) { failed(e); }
    }, [notify, refreshRows, failed]);
    useEffect(() => { actions.current = { fill: t => void fillPage(t), add: t => void addPage(t) }; }, [fillPage, addPage]);

    const menu = useCallback<Api['menu']>(items => {
        const d = window.desktop;
        if (!d) return;
        void d.menu(items.map(i => i && { id: i.id, label: i.label, enabled: i.enabled, keys: i.keys })).then(id => { if (id) items.find(i => i?.id === id)?.run(); }).catch(failed);
    }, [failed]);

    const closeTab = useCallback((id: string) => {
        const gone = tabsNow.current.find(t => t.id === id);
        if (gone && (gone.url || gone.isJob)) closed.current = [...closed.current.slice(-19), gone];
        void window.desktop?.closeTab(id).catch(() => {});
        setTabs(ts => {
            const i = ts.findIndex(t => t.id === id);
            setActiveTab(a => (a === id ? ts[i + 1]?.id ?? ts[i - 1]?.id ?? null : a));
            return ts.filter(t => t.id !== id);
        });
    }, []);

    const remove = (ids: string[]) => setJobs(js => js?.filter(j => !ids.includes(j.id)) ?? null);

    const save = useCallback(async (ids: string[]) => {
        try { await api('/api/queue/save', { jobIds: ids }); remove(ids); await refreshRows(); notify(ids.length === 1 ? 'Saved. It’s under Applications.' : `Saved ${ids.length} jobs. They’re under Applications.`); }
        catch (e) { failed(e); }
    }, [refreshRows, notify, failed]);

    const hide = useCallback(async (ids: string[]) => {
        remove(ids);
        try {
            await api('/api/queue/skip', { jobIds: ids });
            notify(ids.length === 1 ? 'Hidden.' : `Hid ${ids.length} jobs.`, () => { void api('/api/queue/skip', { jobIds: ids, undo: true }).then(loadJobs).catch(failed); });
        } catch (e) { failed(e); void loadJobs(); }
    }, [notify, failed, loadJobs]);

    const markApplied = useCallback(async (ids: string[]) => {
        try { await api('/api/queue/applied', { jobIds: ids }); remove(ids); await refreshRows(); setStatus(await api<Status>('/api/status')); }
        catch (e) { failed(e); }
    }, [refreshRows, failed]);

    const act = useCallback(async (appId: string, body: object) => {
        try { await api(`/api/tracker/${appId}`, body, 'PATCH'); await refreshRows(); } catch (e) { failed(e); }
    }, [refreshRows, failed]);

    const touched = useMemo(() => new Set<string>([...tabs.map(t => jobIdOf(t) ?? t.id), ...(rows ?? []).flatMap(r => (r.jobId ? [r.jobId] : []))]), [tabs, rows]);
    const next = useMemo(() => {
        const byId = new Map((jobs ?? []).map(j => [j.id, j]));
        return order.map(id => byId.get(id)).find(j => j && !touched.has(j.id));
    }, [order, jobs, touched]);
    const openNext = useCallback(() => { if (next) void openJobs([next]); }, [next, openJobs]);

    const activate = useCallback((id: string | null) => setActiveTab(id), []);
    const go = useCallback((href: string) => { setActiveTab(null); router.push(href); }, [router]);

    const reopen = useCallback(() => {
        const t = closed.current.pop();
        if (!t) return;
        if (t.isJob) void openJobs([{ id: t.id, title: t.label, company: t.company, applyUrl: t.applyUrl, autoApply: false }]); else browse(t.url);
    }, [openJobs, browse]);

    // Keyboard. The desktop window forwards these when a job site has the focus.
    const shortcut = useCallback((key: string, shift: boolean): boolean => {
        if (key === 'k' || key === 'p') setPalette(p => !p);
        else if (key === 't') { if (shift) reopen(); else browse(); }
        else if (key === 'l' || key === 'f') { if (!activeTab) return false; setFocusAsk(a => ({ what: key === 'l' ? 'address' : 'find', n: a.n + 1 })); }
        else if (key === 'back') { if (!activeTab) router.back(); }
        else if (key === 'forward') { if (!activeTab) router.forward(); }
        else if (key === 'w') { if (activeTab) closeTab(activeTab); }
        else if (key === 'b') setSidebar(s => !s);
        else if (key === 'tab') {
            const ring = [null, ...tabs.map(t => t.id)];
            setActiveTab(ring[(ring.indexOf(activeTab) + (shift ? -1 : 1) + ring.length) % ring.length]);
        } else if (/^[1-5]$/.test(key)) go(VIEWS[Number(key) - 1].href);
        else return false;
        return true;
    }, [activeTab, tabs, closeTab, go, reopen, browse, router]);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && shortcut(e.key.toLowerCase(), e.shiftKey)) e.preventDefault(); };
        window.addEventListener('keydown', onKey);
        const off = window.desktop?.onShortcut(s => shortcut(s.key, s.shift));
        return () => { window.removeEventListener('keydown', onKey); off?.(); };
    }, [shortcut]);

    const waiting = rows?.filter(r => r.status === 'NEEDS_YOU').length ?? 0;
    const view = VIEWS.find(v => path === v.href || path.startsWith(`${v.href}/`));
    const current = tabs.find(t => t.id === activeTab);

    const commands: Command[] = [
        ...VIEWS.map((v, i) => ({ id: v.href, label: `Go to ${v.label}`, keys: `Ctrl+${i + 1}`, run: () => go(v.href) })),
        { id: 'side', label: 'Show or hide the sidebar', keys: 'Ctrl+B', run: () => setSidebar(s => !s) },
        { id: 'browse', label: 'New browser tab', keys: 'Ctrl+T', run: () => browse() },
        ...SEARCHES.map(s => ({ id: `search:${s.name}`, label: `Search ${s.name}`, run: () => browse(s.url(SEARCH_WHAT, SEARCH_WHERE)) })),
        ...(next ? [{ id: 'next', label: `Open next job: ${next.title}, ${next.company}`, run: openNext }] : []),
        ...(typeof window !== 'undefined' && window.desktop ? [{ id: 'pull', label: 'Look for new jobs now', run: () => { void window.desktop!.pull(); notify('Looking for new jobs. Progress is in the bottom bar.'); } }] : []),
        ...tabs.map(t => ({ id: `tab:${t.id}`, label: `Switch to ${t.label}`, run: () => setActiveTab(t.id) })),
    ];

    const value: Api = {
        jobs, jobsError, rows, status, tabs, activeTab, sidebar, search: { q, set: setQ }, openJobs, refill, openPosting, browse, goTo, fillPage, addJobs, addPage, menu, focusAsk, activate, closeTab, save, hide, markApplied, act, refreshRows,
        setOrder, openNext, hasNext: !!next, notify, external,
    };

    return (
        <WorkbenchContext.Provider value={value}>
            <div className="wb grid h-screen grid-rows-[35px_minmax(0,1fr)_22px] overflow-hidden bg-wb-editor text-[13px] text-wb-text">
                <header className="wb-titlebar flex items-center border-b border-wb-line bg-wb-side">
                    <div className="w-12 shrink-0 text-center text-[13px] font-bold text-wb-accent" aria-hidden>A</div>
                    <span className="w-40 shrink-0 text-[12px] text-wb-dim">AutoApply</span>
                    <div className="flex min-w-0 flex-1 justify-center px-3">
                        <button onClick={() => setPalette(true)} className="no-drag flex h-[24px] w-full max-w-[460px] items-center justify-center gap-2 rounded border border-wb-edge bg-wb-editor text-[12px] text-wb-dim hover:bg-wb-hover hover:text-wb-text">
                            <Icon name="search" size={13} /> Search jobs and commands <kbd className="text-wb-faint">Ctrl+K</kbd>
                        </button>
                    </div>
                    <div className="w-[190px] shrink-0" />
                </header>

                <div className="grid min-h-0 grid-cols-[48px_minmax(0,1fr)]">
                    <nav aria-label="Views" className="flex flex-col border-r border-wb-line bg-wb-side">
                        {VIEWS.map((v, i) => {
                            const on = v === view && !activeTab;
                            return (
                                <Link key={v.href} href={v.href} onClick={() => setActiveTab(null)} title={`${v.label} (Ctrl+${i + 1})`} aria-label={v.label} aria-current={on ? 'page' : undefined}
                                    className={cx('relative flex h-12 items-center justify-center border-l-2', on ? 'border-wb-accent text-white' : 'border-transparent text-wb-faint hover:text-white', v.href === '/settings' && 'mt-auto')}>
                                    <Icon name={v.icon} size={22} />
                                    {v.href === '/applied' && waiting > 0 && <span className="absolute bottom-1.5 right-1.5 min-w-[16px] rounded-full bg-wb-accent px-1 text-center text-[10px] font-semibold leading-4 text-white">{waiting}</span>}
                                    {v.href === '/profile' && !!status?.missing.length && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-amber-400" />}
                                </Link>
                            );
                        })}
                    </nav>

                    <div className="flex min-h-0 min-w-0 flex-col">
                        <div role="tablist" aria-label="Open tabs" className="wb-tabs flex h-[35px] shrink-0 overflow-x-auto border-b border-wb-line bg-wb-side">
                            <TabButton active={!activeTab} label={view?.label ?? 'Jobs'} onClick={() => setActiveTab(null)} icon={view?.icon ?? 'jobs'} />
                            {tabs.map(t => {
                                const row = rows?.find(r => r.jobId === jobIdOf(t));
                                const busy = t.loading || row?.status === 'OPENING' || row?.status === 'FILLING';
                                return <TabButton key={t.id} active={activeTab === t.id} label={t.isJob ? t.label : t.title || t.label} hint={t.company}
                                    onMenu={() => menu([
                                        { id: 'reload', label: 'Reload', enabled: !!t.url, run: () => void window.desktop?.nav(t.id, 'reload') },
                                        { id: 'copy', label: 'Copy address', enabled: !!t.url, run: () => void window.desktop?.copy(t.url!) },
                                        { id: 'out', label: 'Open in your browser', enabled: !!t.url, run: () => external(t.url!) },
                                        null,
                                        { id: 'close', label: 'Close', keys: 'Ctrl+W', run: () => closeTab(t.id) },
                                        { id: 'others', label: 'Close others', enabled: tabs.length > 1, run: () => tabs.filter(x => x.id !== t.id).forEach(x => closeTab(x.id)) },
                                        { id: 'again', label: 'Reopen closed tab', keys: 'Ctrl+Shift+T', enabled: closed.current.length > 0, run: reopen },
                                    ])} onClick={() => setActiveTab(t.id)} onClose={() => closeTab(t.id)}
                                    dot={row?.status === 'SUBMITTED' ? 'bg-emerald-400' : busy ? 'animate-pulse bg-sky-400' : row?.status === 'NEEDS_YOU' && t.fill ? 'bg-amber-400' : undefined} />;
                            })}
                            <button onClick={() => browse()} title="New browser tab (Ctrl+T)" aria-label="New browser tab" className="flex w-[34px] shrink-0 items-center justify-center text-wb-dim hover:bg-wb-hover hover:text-white"><Icon name="plus" size={15} /></button>
                        </div>
                        <div className="relative min-h-0 flex-1">
                            <div className={cx('h-full', current && 'hidden')}>{children}</div>
                            {current && <FormTab key={current.id} tab={current} covered={palette} row={rows?.find(r => r.jobId && r.jobId === jobIdOf(current))} />}
                        </div>
                    </div>
                </div>

                <StatusBar status={status} waiting={waiting} onWaiting={() => go('/applied?show=ready')} onProfile={() => go('/profile')} message={toast} onDone={() => setToast(null)} />
            </div>
            {palette && <Palette commands={commands} jobs={jobs ?? []} onClose={() => setPalette(false)} onJob={j => void openJobs([j])} onSearch={text => { setQ(text); go('/today'); }} />}
        </WorkbenchContext.Provider>
    );
}

function TabButton({ active, label, hint, icon, dot, onClick, onClose, onMenu }: { onMenu?: () => void; active: boolean; label: string; hint?: string; icon?: IconName; dot?: string; onClick: () => void; onClose?: () => void }) {
    return (
        <div className={cx('group flex max-w-[240px] shrink-0 items-center border-r border-t-2 border-r-wb-line', active ? 'border-t-wb-accent bg-wb-editor text-white' : 'border-t-transparent text-wb-dim hover:bg-wb-editor/60')}
            onAuxClick={e => { if (e.button === 1) onClose?.(); }} onContextMenu={e => { e.preventDefault(); onMenu?.(); }}>
            <button role="tab" aria-selected={active} onClick={onClick} title={hint ? `${label}, ${hint}` : label} className="flex h-full min-w-0 items-center gap-2 pl-3 pr-2">
                {icon && <Icon name={icon} size={14} />}
                {dot && <span className={cx('h-2 w-2 shrink-0 rounded-full', dot)} />}
                <span className="truncate">{hint || label}</span>
            </button>
            {onClose && <button onClick={onClose} aria-label={`Close ${label}`} className={cx('mr-1.5 rounded p-0.5 hover:bg-white/10', !active && 'opacity-0 focus:opacity-100 group-hover:opacity-100')}><Icon name="close" size={14} /></button>}
        </div>
    );
}

function StatusBar({ status, waiting, onWaiting, onProfile, message, onDone }: {
    status: Status | null; waiting: number; onWaiting: () => void; onProfile: () => void; message: { text: string; undo?: () => void; action?: string } | null; onDone: () => void;
}) {
    const p = status?.pull;
    return (
        <footer className="flex items-center gap-4 overflow-hidden whitespace-nowrap border-t border-wb-line bg-wb-side px-3 text-[12px] text-wb-dim">
            <span className="flex min-w-0 items-center gap-1.5">
                {p?.pulling ? <><Icon name="sync" size={13} className="animate-spin" /><span className="truncate">Looking for new jobs. {p.step}</span></>
                    : p?.failed ? 'The last search for new jobs failed. It will try again.'
                    : p?.lastIngest ? `Jobs updated ${new Date(p.lastIngest).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : null}
            </span>
            {!!status?.missing.length && <button onClick={onProfile} className="truncate text-amber-300 hover:underline">Profile is missing {status.missing.join(', ')}</button>}
            <div role="status" aria-live="polite" className="ml-auto flex min-w-0 items-center gap-2 text-white">
                {message && <><span className="truncate">{message.text}</span>{message.undo && <button onClick={() => { message.undo!(); onDone(); }} className="text-wb-link hover:underline">{message.action ?? 'Undo'}</button>}</>}
            </div>
            {waiting > 0 && <button onClick={onWaiting} className="hover:text-white">{waiting} ready to submit</button>}
            {status && <span>{status.appliedToday} applied today, {status.appliedTotal} total</span>}
        </footer>
    );
}
