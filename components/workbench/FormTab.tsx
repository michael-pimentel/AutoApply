'use client';

/**
 * An application open inside the window. The job site itself is a native view that the
 * desktop shell lays over the empty area here; beside it is what AutoApply filled in and
 * what's left for you. You press Submit in the form.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TrackerRow } from '@/lib/queue/tracker';
import { cx, useWorkbench, type Tab } from './context';
import { Icon } from './icons';
import SidePanel from './Split';

export default function FormTab({ tab, row, covered }: { tab: Tab; row?: TrackerRow; covered: boolean }) {
    const w = useWorkbench();
    const area = useRef<HTMLDivElement>(null);
    const [panel, setPanel] = useState(true);

    // Native views sit above the page, so step aside while the command box is open.
    useLayoutEffect(() => {
        const el = area.current;
        const d = window.desktop;
        if (!el || !d) return;
        const place = () => { const r = el.getBoundingClientRect(); void d.showTab(covered ? null : tab.id, { x: r.x, y: r.y, width: r.width, height: r.height }).catch(() => {}); };
        place();
        const watch = new ResizeObserver(place);
        watch.observe(el);
        window.addEventListener('resize', place);
        return () => { watch.disconnect(); window.removeEventListener('resize', place); void d.showTab(null).catch(() => {}); };
    }, [tab.id, covered]);

    const applied = row?.status === 'SUBMITTED';
    const nav = (a: 'back' | 'forward' | 'reload') => void window.desktop?.nav(tab.id, a);
    let host = '';
    try { host = tab.url ? new URL(tab.url).hostname : ''; } catch { /* blank */ }

    return (
        <div className="flex h-full min-h-0">
            <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex h-[35px] shrink-0 items-center gap-1 border-b border-wb-line px-2">
                    <Tool icon="back" label="Back" off={!tab.back} onClick={() => nav('back')} />
                    <Tool icon="forward" label="Forward" off={!tab.forward} onClick={() => nav('forward')} />
                    <Tool icon="reload" label="Reload the page" onClick={() => nav('reload')} />
                    <div title={tab.url} className="mx-1 flex h-[24px] min-w-0 flex-1 select-text items-center truncate rounded border border-wb-edge bg-wb-side px-2 text-[12px] text-wb-dim">{host || 'Opening…'}</div>
                    <Tool icon="external" label="Open in your browser instead" onClick={() => w.external(tab.url || tab.applyUrl)} />
                    <Tool icon="panel" label={panel ? 'Hide the side panel' : 'Show the side panel'} onClick={() => setPanel(p => !p)} />
                    {tab.isJob && !applied && <button className="wb-btn ml-1" title="Count it as applied" onClick={() => void w.markApplied([tab.id])}>I applied</button>}
                    <button className={cx('ml-1', applied ? 'wb-btn-primary' : 'wb-btn')} disabled={!w.hasNext} title="Open the next job in your list" onClick={w.openNext}>Next job</button>
                </div>
                <div ref={area} className="min-h-0 flex-1 bg-wb-editor">
                    {tab.error ? <p className="p-6 text-wb-dim">This page didn’t load ({tab.error}). <button className="text-wb-link hover:underline" onClick={() => nav('reload')}>Try again</button></p>
                        : typeof window !== 'undefined' && !window.desktop && <p className="p-6 text-wb-dim">Open AutoApply from its Desktop icon to see job sites here.</p>}
                </div>
            </div>
            {panel && tab.isJob && (
                <SidePanel id="form" side="right" width={300} min={230} max={520} label="Application">
                    <div className="shrink-0 border-b border-wb-line px-4 py-3">
                        <div className="font-semibold text-white">{tab.label}</div>
                        <div className="text-wb-dim">{tab.company}</div>
                    </div>
                    {applied ? <Applied row={row} /> : tab.fill ? <Filled tab={tab} row={row} /> : <ByHand />}
                </SidePanel>
            )}
        </div>
    );
}

function Tool({ icon, label, off, onClick }: { icon: Parameters<typeof Icon>[0]['name']; label: string; off?: boolean; onClick: () => void }) {
    return <button onClick={onClick} disabled={off} title={label} aria-label={label} className="rounded p-1 text-wb-dim hover:bg-wb-hover hover:text-white disabled:opacity-35"><Icon name={icon} /></button>;
}

function Applied({ row }: { row: TrackerRow }) {
    return (
        <div className="p-4">
            <p className="flex items-center gap-2 font-semibold text-emerald-300"><Icon name="check" /> Applied</p>
            <p className="mt-1 text-wb-dim">{row.submittedAt && new Date(row.submittedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. It’s in your Applications list.</p>
        </div>
    );
}

const SOURCE: Record<string, string> = { profile: 'Profile', std: 'Saved answer', bank: 'Saved answer', llm: 'AI wrote this', skip: 'Site filled this in' };

function Filled({ tab, row }: { tab: Tab; row?: TrackerRow }) {
    const w = useWorkbench();
    const jump = (field?: string) => { if (field) void window.desktop?.jump(tab.id, field).then(ok => { if (!ok) w.notify('That question isn’t on the page any more.'); }).catch(() => {}); };

    if (row?.status === 'FAILED') return (
        <div className="p-4">
            <p className="text-amber-200">{row.errorMessage ?? 'The form couldn’t be filled in.'}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
                <button className="wb-btn" onClick={() => void w.refill(tab)}>Try again</button>
                <button className="wb-btn" onClick={() => w.openPosting(tab)}>Open the posting</button>
            </div>
        </div>
    );
    if (!row || row.status === 'OPENING' || row.status === 'FILLING') return (
        <div className="p-4"><p className="text-white">Filling in the form</p><div className="wb-busy mt-2" /><p className="mt-3 text-wb-dim">Your resume and profile answers go in first. You can look at other jobs meanwhile.</p></div>
    );
    if (row.status === 'QUEUED') return (
        <div className="p-4"><p className="text-wb-dim">Filling in stopped before it finished.</p><button className="wb-btn mt-3" onClick={() => void w.refill(tab)}>Fill in again</button></div>
    );

    const check = [...row.needsInput.map(n => ({ q: n.question, note: n.reason, field: n.field })), ...row.answers.filter(a => a.source === 'llm' || a.source === 'skip').map(a => ({ q: a.question, note: `${SOURCE[a.source]}: ${a.answer}`, field: a.field }))];
    const done = row.answers.filter(a => a.source !== 'llm' && a.source !== 'skip');
    return (
        <>
            <div className="min-h-0 flex-1 overflow-y-auto">
                <Heading>Check these <b>{check.length}</b></Heading>
                {!check.length && <p className="px-4 pb-3 text-wb-dim">Nothing was left blank.</p>}
                {check.map((c, i) => <Item key={i} onClick={() => jump(c.field)} q={c.q} a={c.note} warn />)}
                <Heading>Filled in <b>{done.length}</b></Heading>
                {done.map((a, i) => <Item key={i} onClick={() => jump(a.field)} q={a.question} a={a.answer} />)}
            </div>
            <div className="shrink-0 border-t border-wb-line p-3 text-wb-dim">
                When it all looks right, press Submit in the form.
                <button className="ml-1 text-wb-link hover:underline" title="Start this form over with your current profile" onClick={() => void w.refill(tab)}>Fill in again</button>
            </div>
        </>
    );
}

const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="sticky top-0 flex h-[26px] items-center gap-2 border-y border-wb-line bg-wb-side px-4 font-semibold text-wb-text [&_b]:font-normal [&_b]:text-wb-faint">{children}</h2>;

function Item({ q, a, warn, onClick }: { q: string; a: string; warn?: boolean; onClick: () => void }) {
    return (
        <button onClick={onClick} title="Show it in the form" className={cx('block w-full border-l-2 px-4 py-1.5 text-left hover:bg-wb-hover', warn ? 'border-amber-400' : 'border-transparent')}>
            <span className="line-clamp-2 text-wb-dim">{q}</span>
            <span className={cx('line-clamp-3 break-words', warn ? 'text-amber-200' : 'text-white')}>{a}</span>
        </button>
    );
}

/** For sites AutoApply can't fill in: your details, one click to copy each. */
function ByHand() {
    const w = useWorkbench();
    const [items, setItems] = useState<Array<{ label: string; value: string }> | null>(null);
    const [copied, setCopied] = useState('');
    useEffect(() => { fetch('/api/profile/quick').then(r => (r.ok ? r.json() : [])).then(setItems).catch(() => setItems([])); }, []);
    return (
        <div className="min-h-0 flex-1 overflow-y-auto">
            <p className="px-4 py-3 text-wb-dim">AutoApply can’t fill in this site. Click a detail to copy it, then paste it into the form. Press “I applied” when you’ve sent it.</p>
            {items?.map(i => (
                <button key={i.label} onClick={() => void navigator.clipboard.writeText(i.value).then(() => setCopied(i.label)).catch(() => w.notify('Couldn’t copy that.'))} className="group flex w-full items-center gap-3 border-t border-wb-line px-4 py-1.5 text-left hover:bg-wb-hover">
                    <span className="min-w-0 flex-1"><span className="block text-[12px] text-wb-faint">{i.label}</span><span className="block truncate text-white">{i.value}</span></span>
                    <span className="text-[12px] text-wb-dim">{copied === i.label ? 'Copied' : <Icon name="copy" size={14} />}</span>
                </button>
            ))}
        </div>
    );
}
