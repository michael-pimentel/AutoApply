'use client';

import { createContext, useContext } from 'react';
import type { QueueJob } from '@/lib/queue/today';
import type { TrackerRow } from '@/lib/queue/tracker';

/** What the desktop window offers the page (electron/preload.cjs). Missing in a normal browser. */
export interface Desktop {
    openTab(id: string, opts: { url?: string; fill?: boolean }): Promise<void>;
    showTab(id: string | null, rect?: { x: number; y: number; width: number; height: number }): Promise<void>;
    closeTab(id: string): Promise<void>;
    nav(id: string, action: 'back' | 'forward' | 'reload'): Promise<void>;
    jump(id: string, field: string): Promise<boolean>;
    openExternal(url: string): Promise<void>;
    pull(): Promise<void>;
    onTab(fn: (t: TabState & { id: string }) => void): () => void;
    onTabOpened(fn: (t: { id: string; url: string }) => void): () => void;
    onShortcut(fn: (s: { key: string; shift: boolean }) => void): () => void;
}
declare global { interface Window { desktop?: Desktop } }

export interface TabState { url?: string; title?: string; loading?: boolean; back?: boolean; forward?: boolean; error?: string }
/** A job (or a link opened from one) in its own tab. Job tabs use the job's id. */
export interface Tab extends TabState { id: string; label: string; company: string; applyUrl: string; fill: boolean; isJob: boolean }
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
export const fillable = (ats: string | null) => ['GREENHOUSE', 'LEVER', 'ASHBY'].includes(ats ?? '');

export function ago(iso: string, now = Date.now()): string {
    const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 31 ? `${days} days ago` : `${Math.floor(days / 30)} mo ago`;
}
