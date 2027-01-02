'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { TrackerRow } from '@/lib/queue/tracker';
import { MAX_OPEN, cx, fillable, useWorkbench, type Openable } from './context';
import { Icon } from './icons';
import SidePanel from './Split';

const GROUPS = [
    { key: 'ready', label: 'Ready to submit', statuses: ['NEEDS_YOU', 'OPENING', 'FILLING'], empty: 'Forms you’ve opened but haven’t submitted show up here.' },
    { key: 'applied', label: 'Applied', statuses: ['SUBMITTED'], empty: 'Nothing yet. Open a job, check the form and press Submit, and it shows up here.' },
    { key: 'saved', label: 'Saved', statuses: ['QUEUED', 'SUBMITTING', 'MANUAL'], empty: 'Jobs you save for later show up here.' },
    { key: 'failed', label: 'Closed or failed', statuses: ['FAILED', 'REJECTED'], empty: 'Postings that closed, and forms that couldn’t be filled in, show up here.' },
];
const STATUS: Record<string, [string, string]> = {
    SUBMITTED: ['Applied', 'text-emerald-300'], NEEDS_YOU: ['Ready to submit', 'text-amber-300'], OPENING: ['Opening', 'text-sky-300'], FILLING: ['Filling in', 'text-sky-300'],
    QUEUED: ['Saved', ''], SUBMITTING: ['Saved', ''], MANUAL: ['Saved', ''], FAILED: ['Failed', 'text-red-300'], REJECTED: ['Rejected', 'text-red-300'],
};
const GRID = { gridTemplateColumns: 'minmax(180px,2.2fr) minmax(110px,1.2fr) minmax(110px,1.1fr) 120px 84px 130px' };
const ROW = 26;
const whenOf = (r: TrackerRow) => r.submittedAt ?? r.lastAttemptAt ?? r.approvedAt;
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const openable = (r: TrackerRow): Openable | null => (r.jobId && r.applyUrl ? { id: r.jobId, title: r.title, company: r.company, applyUrl: r.applyUrl, autoApply: fillable(r.applyAts) } : null);

export default function ApplicationsView({ initial }: { initial: string }) {
    const w = useWorkbench();
    const [group, setGroup] = useState(GROUPS.some(g => g.key === initial) ? initial : 'ready');
    useEffect(() => { if (GROUPS.some(g => g.key === initial)) setGroup(initial); }, [initial]);
    const [q, setQ] = useState('');
    const [current, setCurrent] = useState<string | null>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const rows = w.rows ?? [];
    const g = GROUPS.find(x => x.key === group)!;

    const shown = useMemo(() => {
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        return (w.rows ?? []).filter(r => g.statuses.includes(r.status) && words.every(x => `${r.title} ${r.company} ${r.location ?? ''}`.toLowerCase().includes(x)))
            .sort((a, b) => (whenOf(b) ?? '').localeCompare(whenOf(a) ?? ''));
    }, [w.rows, g, q]);
    const index = Math.max(0, shown.findIndex(r => r.id === current));
    const row = shown[index];
    const virtual = useVirtualizer({ count: shown.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 12 });
    const open = (r: TrackerRow) => { const o = openable(r); if (o) void w.openJobs([o]); };
    const move = (i: number) => { const r = shown[Math.max(0, Math.min(shown.length - 1, i))]; if (r) { setCurrent(r.id); virtual.scrollToIndex(shown.indexOf(r)); } };
    const nextBatch = shown.filter(r => !w.tabs.some(t => t.id === r.jobId)).flatMap(r => openable(r) ?? []).slice(0, MAX_OPEN);

    function exportCsv() {
        const cell = (v: string | null) => { const s = v ?? ''; return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
        const lines = [['Status', 'Company', 'Title', 'Location', 'Applied', 'Saved', 'Link'], ...rows.map(r => [STATUS[r.status]?.[0] ?? r.status, r.company, r.title, r.location, r.submittedAt, r.approvedAt, r.applyUrl])];
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([lines.map(l => l.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
        a.download = `applications-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    return (
        <div className="flex h-full min-h-0">
            {w.sidebar && (
                <SidePanel id="filters" side="left" width={250} min={190} max={420} label="Application groups">
                    <div className="flex h-[35px] shrink-0 items-center px-4 text-[12px] text-wb-dim">Applications</div>
                    {GROUPS.map(x => (
                        <button key={x.key} aria-pressed={x.key === group} onClick={() => { setGroup(x.key); setCurrent(null); }} className={cx('flex h-[24px] items-center px-4 text-left', x.key === group ? 'bg-wb-select text-white' : 'hover:bg-wb-hover')}>
                            {x.label}<span className="ml-auto tabular-nums text-[12px] text-wb-dim">{rows.filter(r => x.statuses.includes(r.status)).length}</span>
                        </button>
                    ))}
                    <button onClick={exportCsv} disabled={!rows.length} className="wb-btn m-4 mt-auto">Export to a spreadsheet</button>
                </SidePanel>
            )}
            <section aria-label={g.label} className="flex min-w-0 flex-1 flex-col">
                <div className="flex h-[35px] shrink-0 items-center gap-2 border-b border-wb-line px-2">
                    <div className="relative w-full max-w-[320px]">
                        <Icon name="search" size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-wb-faint" />
                        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Filter by title, company or city" aria-label="Filter applications" className="wb-input h-[24px] w-full pl-7" />
                    </div>
                    <span className="tabular-nums text-wb-dim">{shown.length}</span>
                    {(group === 'saved' || group === 'ready') && nextBatch.length > 0 && <button className="wb-btn-primary ml-auto" onClick={() => void w.openJobs(nextBatch)}>Open {nextBatch.length === 1 ? 'it' : `next ${nextBatch.length}`}</button>}
                </div>
                <div className="grid h-[24px] shrink-0 items-center border-b border-wb-line bg-wb-side pr-[10px] text-[12px] text-wb-dim [&>*]:px-2" style={GRID}><span>Title</span><span>Company</span><span>Location</span><span>Status</span><span>Form</span><span>Date</span></div>
                <div ref={scroller} tabIndex={0} role="listbox" aria-label={g.label} className="wb-list min-h-0 flex-1 overflow-y-scroll focus:outline-none"
                    onKeyDown={e => { const k: Record<string, () => void> = { ArrowDown: () => move(index + 1), ArrowUp: () => move(index - 1), Home: () => move(0), End: () => move(shown.length - 1), Enter: () => { if (row) open(row); } }; if (k[e.key]) { e.preventDefault(); k[e.key](); } }}>
                    {w.rows && !shown.length && <p className="p-6 text-wb-dim">{q ? 'No matches.' : g.empty}</p>}
                    <div className="relative" style={{ height: virtual.getTotalSize() }}>
                        {virtual.getVirtualItems().map(v => {
                            const r = shown[v.index];
                            const [label, tone] = STATUS[r.status] ?? [r.status, ''];
                            return (
                                <div key={r.id} role="option" aria-selected={r.id === row?.id} onClick={() => setCurrent(r.id)} onDoubleClick={() => open(r)}
                                    className={cx('wb-row absolute inset-x-0 grid cursor-default items-center [&>*]:truncate [&>*]:px-2', r.id === row?.id ? 'is-on' : 'hover:bg-wb-hover')} style={{ ...GRID, height: ROW, transform: `translateY(${v.start}px)` }}>
                                    <span className="text-white">{r.title}</span><span>{r.company}</span><span className="text-wb-dim">{r.location}</span><span className={tone}>{label}</span>
                                    <span className={fillable(r.applyAts) ? 'text-emerald-300' : 'text-wb-faint'}>{fillable(r.applyAts) ? 'Fills in' : 'By hand'}</span><span className="text-wb-dim">{date(whenOf(r))}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>
            <SidePanel id="details" side="right" width={372} min={280} max={720} label="Application details">
                {row ? <Detail key={row.id} r={row} onOpen={() => open(row)} /> : <p className="p-4 text-wb-dim">Select an application to see its answers.</p>}
            </SidePanel>
        </div>
    );
}

const SOURCE: Record<string, string> = { profile: 'Profile', std: 'Saved answer', bank: 'Saved answer', llm: 'AI wrote this', skip: 'Filled in by the site' };

function Detail({ r, onOpen }: { r: TrackerRow; onOpen: () => void }) {
    const w = useWorkbench();
    const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(r.needsInput.filter(n => n.suggested && (!n.options?.length || n.options.includes(n.suggested))).map(n => [n.key ?? n.question, n.suggested!])));
    const done = r.status === 'SUBMITTED';
    return (
        <div className="flex h-full min-h-0 flex-col">
            <div className="shrink-0 border-b border-wb-line p-4">
                <h1 className="select-text text-[16px] font-semibold leading-snug text-white">{r.title || 'Job removed'}</h1>
                <p className="mt-0.5 select-text">{r.company}{r.location && <span className="text-wb-dim">, {r.location}</span>}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {!done && openable(r) && <button className="wb-btn-primary" onClick={onOpen}>{fillable(r.applyAts) ? 'Fill in application' : 'Open application'}</button>}
                    {!done && <button className="wb-btn" onClick={() => void w.act(r.id, { action: 'mark_applied' })}>I applied</button>}
                    {!done && <button className="wb-btn" onClick={() => { w.closeTab(r.jobId ?? ''); void w.act(r.id, { action: 'drop' }); }}>Remove</button>}
                    {r.applyUrl && <button className="wb-btn px-1.5" title="Open in your browser" aria-label="Open in your browser" onClick={() => w.external(r.applyUrl!)}><Icon name="external" size={14} /></button>}
                </div>
            </div>
            <div className="min-h-0 flex-1 select-text overflow-y-auto p-4">
                {r.errorMessage && !done && <p className="mb-4 text-amber-200">{r.errorMessage}</p>}
                {!done && r.needsInput.length > 0 && (
                    <section className="mb-5">
                        <h2 className="font-semibold text-white">Questions left for you</h2>
                        <p className="mb-3 mt-0.5 text-wb-dim">Answers you save here are used on later forms. They don’t change a form that’s already open.</p>
                        {r.needsInput.map(n => {
                            const k = n.key ?? n.question;
                            const set = (v: string) => setAnswers(a => ({ ...a, [k]: v }));
                            return (
                                <label key={k} className="mb-3 block">{n.question}<span className="mb-1 block text-[12px] text-wb-faint">{n.reason}</span>
                                    {n.options?.length ? <select className="wb-input h-[26px] w-full px-1.5" value={answers[k] ?? ''} onChange={e => set(e.target.value)}><option value="">Choose…</option>{n.options.map(o => <option key={o}>{o}</option>)}</select>
                                        : <input className="wb-input h-[26px] w-full px-2" value={answers[k] ?? ''} onChange={e => set(e.target.value)} />}
                                </label>
                            );
                        })}
                        <button className="wb-btn" disabled={!Object.values(answers).some(v => v.trim())} onClick={() => void w.act(r.id, { action: 'answer', answers: r.needsInput.map(n => ({ key: n.key, question: n.question, answer: answers[n.key ?? n.question] ?? '' })) })}>Save answers</button>
                    </section>
                )}
                {r.answers.length > 0 ? <section>
                    <h2 className="mb-2 font-semibold text-white">What AutoApply filled in</h2>
                    {r.answers.map((a, i) => <div key={i} className="border-t border-wb-line py-1.5"><div className="flex gap-3 text-wb-dim"><span className="min-w-0 flex-1">{a.question}</span><span className="shrink-0 text-[12px] text-wb-faint">{SOURCE[a.source] ?? a.source}</span></div><div className="whitespace-pre-wrap break-words text-white">{a.answer}</div></div>)}
                </section> : !r.errorMessage && <p className="text-wb-dim">{done ? 'You applied to this one yourself, so there are no answers to show.' : fillable(r.applyAts) ? 'Open it and AutoApply fills in the form for you to check.' : 'This one is on a site AutoApply can’t fill in. It opens here with your details ready to copy.'}</p>}
            </div>
        </div>
    );
}
