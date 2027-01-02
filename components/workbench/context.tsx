'use client';

import { createContext, useContext } from 'react';
import type { QueueJob } from '@/lib/queue/today';
import type { TrackerRow } from '@/lib/queue/tracker';
import type { PageJobs } from '@/lib/sources/capture';

/** What the desktop window offers the page (electron/preload.cjs). Missing in a normal browser. */
export interface Desktop {
    openTab(id: string, opts: { url?: string; fill?: boolean }): Promise<void>;
    showTab(id: string | null, rect?: { x: number; y: number; width: number; height: number }): Promise<void>;
    closeTab(id: string): Promise<void>;
    nav(id: string, action: 'back' | 'forward' | 'reload' | 'stop' | 'go' | 'find' | 'find-next' | 'zoom-in' | 'zoom-out' | 'zoom-reset', value?: string): Promise<void>;
    fillTab(id: string, jobId: string): Promise<boolean>;
    readTab(id: string): Promise<PageJobs | null>;
    menu(items: Array<{ id: string; label: string; enabled?: boolean; keys?: string } | null>): Promise<string | null>;
    copy(text: string): Promise<void>;
    showFile(file: string): Promise<void>;
    jump(id: string, field: string): Promise<boolean>;
    openExternal(url: string): Promise<void>;
    pull(): Promise<void>;
    onTab(fn: (t: TabState & { id: string }) => void): () => void;
    onTabOpened(fn: (t: { id: string; url: string; background?: boolean; from?: string }) => void): () => void;
    onNotice(fn: (n: { text: string; file?: string }) => void): () => void;
    onFound(fn: (r: { id: string; at: number; of: number }) => void): () => void;
    onPageAction(fn: (a: { id: string; action: 'fill' | 'add' }) => void): () => void;
    onShortcut(fn: (s: { key: string; shift: boolean }) => void): () => void;
}
declare global { interface Window { desktop?: Desktop } }

export interface TabState { url?: string; title?: string; loading?: boolean; back?: boolean; forward?: boolean; error?: string }
/** A job or a web page in its own tab. Job tabs use the job's id; a web tab gets a jobId once you fill in or add its page. */
export interface Tab extends TabState { id: string; label: string; company: string; applyUrl: string; fill: boolean; isJob: boolean; jobId?: string }
export const jobIdOf = (t: Tab) => (t.isJob ? t.id : t.jobId);
export interface Openable { id: string; title: string; company: string; applyUrl: string; autoApply: boolean }

export interface Status {
    appliedToday: number; appliedTotal: number; missing: string[];
    pull: { lastIngest?: string; newJobs?: number; pulling?: boolean; step?: string; failed?: boolean };
}

export interface Workbench {
    jobs: QueueJob[] | null;
    jobsError: string | null;
    rows: TrackerRow[] | null;
    status: Status | null;
    tabs: Tab[];
    activeTab: string | null;
    sidebar: boolean;
    search: { q: string; set: (q: string) => void };
    openJobs: (jobs: Openable[]) => Promise<void>;
    refill: (tab: Tab) => Promise<void>;
    openPosting: (tab: Tab) => void;
    /** A new browser tab: a web address, or the start page. */
    browse: (url?: string) => void;
    /** Goes somewhere in a tab that's already open. */
    goTo: (tab: Tab, text: string) => void;
    fillPage: (tab: Tab) => Promise<void>;
    addJobs: (tab: Tab) => Promise<void>;
    addPage: (tab: Tab) => Promise<void>;
    menu: (items: Array<{ id: string; label: string; enabled?: boolean; keys?: string; run: () => void } | null>) => void;
    /** Bumped when Ctrl+L or Ctrl+F is pressed on a page. */
    focusAsk: { what: 'address' | 'find'; n: number };
    activate: (id: string | null) => void;
    closeTab: (id: string) => void;
    save: (ids: string[]) => Promise<void>;
    hide: (ids: string[]) => Promise<void>;
    markApplied: (ids: string[]) => Promise<void>;
    act: (appId: string, body: object) => Promise<void>;
    refreshRows: () => Promise<void>;
    /** The job list as currently filtered and sorted, for "Next job". */
    setOrder: (ids: string[]) => void;
    openNext: () => void;
    hasNext: boolean;
    notify: (text: string, undo?: () => void) => void;
    external: (url: string) => void;
}

export const WorkbenchContext = createContext<Workbench | null>(null);
export function useWorkbench(): Workbench {
    const w = useContext(WorkbenchContext);
    if (!w) throw new Error('useWorkbench outside Workbench');
    return w;
}

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');
/** The server's limit too (lib/queue/today.ts). */
export const MAX_OPEN = 10;
/** One-page forms with no account. Everything else fills in step by step. */
export const onePage = (ats: string | null) => ['GREENHOUSE', 'LEVER', 'ASHBY'].includes(ats ?? '');

/** Searches on the big job sites, already filled in. You sign in there as yourself. */
export const SEARCHES: Array<{ name: string; url: (what: string, where: string) => string }> = [
    { name: 'LinkedIn', url: (q, l) => `https://www.linkedin.com/jobs/search/?${new URLSearchParams({ keywords: q, location: l, f_E: '1,2', sortBy: 'DD' })}` },
    { name: 'Indeed', url: (q, l) => `https://www.indeed.com/jobs?${new URLSearchParams({ q, l, sort: 'date' })}` },
    { name: 'Handshake', url: q => `https://app.joinhandshake.com/job-search?${new URLSearchParams({ query: q })}` },
    { name: 'Wellfound', url: () => 'https://wellfound.com/jobs' },
    { name: 'ZipRecruiter', url: (q, l) => `https://www.ziprecruiter.com/jobs-search?${new URLSearchParams({ search: q, location: l })}` },
    { name: 'Glassdoor', url: (q, l) => `https://www.glassdoor.com/Job/jobs.htm?${new URLSearchParams({ 'sc.keyword': `${q} ${l}` })}` },
    { name: 'Dice', url: (q, l) => `https://www.dice.com/jobs?${new URLSearchParams({ q, location: l })}` },
    { name: 'Google Jobs', url: (q, l) => `https://www.google.com/search?${new URLSearchParams({ q: `${q} jobs ${l}`, udm: '8' })}` },
];
const JOB_LISTS = /(^|\.)(linkedin|indeed|ziprecruiter|wellfound|joinhandshake|glassdoor|dice)\.com$/;
export const isJobSite = (url?: string) => { try { return !!url && JOB_LISTS.test(new URL(url).hostname); } catch { return false; } };

export function ago(iso: string, now = Date.now()): string {
    const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 31 ? `${days} days ago` : `${Math.floor(days / 30)} mo ago`;
}
