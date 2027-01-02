'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { QueueJob } from '@/lib/queue/today';
import { cx } from './context';

export interface Command { id: string; label: string; keys?: string; run: () => void }

export default function Palette({ commands, jobs, onClose, onJob, onSearch }: { commands: Command[]; jobs: QueueJob[]; onClose: () => void; onJob: (j: QueueJob) => void; onSearch: (q: string) => void }) {
    const [q, setQ] = useState('');
    const [at, setAt] = useState(0);
    const list = useRef<HTMLDivElement>(null);

    const items = useMemo(() => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        const has = (s: string) => words.every(w => s.toLowerCase().includes(w));
        const cmds = commands.filter(c => has(c.label)).map(c => ({ ...c, hint: c.keys ?? '' }));
        if (!words.length) return cmds;
        const found = jobs.filter(j => has(`${j.title} ${j.company} ${j.location ?? ''}`));
        return [
            ...found.slice(0, 12).map(j => ({ id: j.id, label: j.title, hint: [j.company, j.location?.split(';')[0]].filter(Boolean).join(', '), run: () => onJob(j) })),
            { id: 'filter', label: `Show all ${found.length.toLocaleString()} matches for “${q.trim()}” in the job list`, hint: '', run: () => onSearch(q.trim()) },
            ...cmds,
        ];
    }, [q, commands, jobs, onJob, onSearch]);

    useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);

    const pick = (i: number) => { const item = items[i]; if (item) { onClose(); item.run(); } };
    return (
        <div className="fixed inset-0 z-50" onMouseDown={onClose}>
            <div role="dialog" aria-label="Search jobs and commands" onMouseDown={e => e.stopPropagation()}
                className="mx-auto mt-1.5 w-[600px] max-w-[90vw] rounded-md border border-wb-edge bg-[#222] text-[13px] text-wb-text shadow-[0_8px_30px_rgba(0,0,0,.6)]">
                <input autoFocus value={q} onChange={e => { setQ(e.target.value); setAt(0); }} placeholder="Job title, company, city, or a command" aria-label="Search"
                    onKeyDown={e => {
                        if (e.key === 'Escape') onClose();
                        else if (e.key === 'ArrowDown') { e.preventDefault(); setAt(i => Math.min(i + 1, items.length - 1)); }
                        else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(i => Math.max(i - 1, 0)); }
                        else if (e.key === 'Enter') { e.preventDefault(); pick(at); }
                    }}
                    className="m-1.5 h-[28px] w-[calc(100%-12px)] rounded-sm border border-wb-accent bg-wb-input px-2 text-white placeholder:text-wb-faint focus:outline-none" />
                <div ref={list} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto pb-1.5">
                    {items.map((it, i) => (
                        <div key={it.id} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => pick(i)}
                            className={cx('mx-1.5 flex h-[26px] cursor-pointer items-center gap-3 rounded-sm px-2', i === at && 'bg-wb-select text-white')}>
                            <span className="truncate">{it.label}</span><span className={cx('ml-auto max-w-[45%] shrink-0 truncate text-[12px]', i === at ? 'text-white/80' : 'text-wb-faint')}>{it.hint}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
