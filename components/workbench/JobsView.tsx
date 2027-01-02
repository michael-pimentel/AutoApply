'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { QueueJob } from '@/lib/queue/today';
import { AGES, DEFAULT_FILTERS, FIELDS, LEVELS, LEVEL_NAME, applyFilters, countFor, placesOf, sourceGroup, sourceName, type Filters, type SortKey } from './filters';
import { MAX_OPEN, ago, cx, useWorkbench } from './context';
import { Icon } from './icons';
import SidePanel from './Split';

const ROW = 26;
const STORE = 'jobs:filters:2';
const COLUMNS: Array<{ key: SortKey; label: string; width: string; desc?: boolean }> = [
    { key: 'rank', label: 'Match', width: '58px', desc: true },
    { key: 'title', label: 'Title', width: 'minmax(150px,2.6fr)' },
    { key: 'company', label: 'Company', width: 'minmax(88px,1.1fr)' },
    { key: 'location', label: 'Location', width: 'minmax(88px,1.1fr)' },
    { key: 'level', label: 'Level', width: '78px' },
    { key: 'years', label: 'Experience', width: '82px' },
    { key: 'posted', label: 'Posted', width: '86px', desc: true },
    { key: 'apply', label: 'Form', width: '70px' },
];
const GRID = { gridTemplateColumns: `34px ${COLUMNS.map(c => c.width).join(' ')}` };

const yearsText = (j: QueueJob) => j.years != null ? (j.years === 0 ? 'None' : `${j.years}+ yr${j.years > 1 ? 's' : ''}`) : j.read ? 'Not stated' : 'Unknown';
const place = (j: QueueJob) => j.location ? (j.remote && !/remote/i.test(j.location) ? `Remote, ${j.location}` : j.location) : j.remote ? 'Remote' : 'Not listed';

export default function JobsView() {
    const w = useWorkbench();
    const { jobs, search, setOrder, sidebar } = w;
    const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
    const [now, setNow] = useState(() => Date.now());
    const [current, setCurrent] = useState<string | null>(null);
    const [checked, setChecked] = useState<Set<string>>(new Set());
    const scroller = useRef<HTMLDivElement>(null);
    const searchBox = useRef<HTMLInputElement>(null);

    useEffect(() => {
        try { const s = JSON.parse(localStorage.getItem(STORE) ?? 'null'); if (s) setF({ ...DEFAULT_FILTERS, ...s, q: '' }); } catch { /* defaults */ }
    }, []);
    const change = useCallback((c: Partial<Filters>) => setF(prev => {
        const next = { ...prev, ...c };
        localStorage.setItem(STORE, JSON.stringify(next));
        return next;
    }), []);
    useEffect(() => { setNow(Date.now()); }, [jobs]);

    const filters = useMemo(() => ({ ...f, q: search.q }), [f, search.q]);
    const shown = useMemo(() => applyFilters(jobs ?? [], filters, now), [jobs, filters, now]);
    useEffect(() => { setOrder(shown.map(j => j.id)); }, [shown, setOrder]);
    useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [filters]);

    const index = Math.max(0, shown.findIndex(j => j.id === current));
    const job = shown[index];
    const rows = useVirtualizer({ count: shown.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 12 });

    const picked = shown.filter(j => checked.has(j.id));
    const toggle = (id: string) => setChecked(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
    const move = (to: number) => { const i = Math.max(0, Math.min(shown.length - 1, to)); if (shown[i]) { setCurrent(shown[i].id); rows.scrollToIndex(i); } };
    /** Acting on the current row moves the selection to the one after it, so you can keep going. */
    const actOn = (list: QueueJob[], fn: (ids: string[]) => void) => {
        if (!list.length) return;
        const ids = list.map(j => j.id);
        if (job && ids.includes(job.id)) setCurrent((shown.slice(index + 1).find(j => !ids.includes(j.id)) ?? shown.slice(0, index).reverse().find(j => !ids.includes(j.id)))?.id ?? null);
        fn(ids);
        setChecked(new Set());
    };
    const open = (list: QueueJob[]) => { void w.openJobs(list); setChecked(s => { const n = new Set(s); list.slice(0, MAX_OPEN).forEach(j => n.delete(j.id)); return n; }); };

    const onKey = (e: React.KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const target = picked.length ? picked : job ? [job] : [];
        const page = Math.floor((scroller.current?.clientHeight ?? 400) / ROW) - 1;
        const keys: Record<string, () => void> = {
            ArrowDown: () => move(index + 1), ArrowUp: () => move(index - 1), PageDown: () => move(index + page), PageUp: () => move(index - page),
            Home: () => move(0), End: () => move(shown.length - 1), Enter: () => { if (target.length) open(target); }, ' ': () => { if (job) toggle(job.id); },
            s: () => actOn(target, w.save), h: () => actOn(target, w.hide), Delete: () => actOn(target, w.hide), '/': () => searchBox.current?.focus(),
        };
        const run = keys[e.key];
        if (run) { e.preventDefault(); run(); }
    };

    const rowMenu = (j: QueueJob) => {
        setCurrent(j.id);
        const many = picked.length > 1 && checked.has(j.id) ? picked : [j];
        const n = many.length > 1 ? ` ${many.length} jobs` : '';
        w.menu([
            { id: 'open', label: n ? `Fill in${n}` : 'Fill in application', keys: 'Enter', run: () => open(many) },
            { id: 'save', label: `Save${n || ' for later'}`, keys: 'S', run: () => actOn(many, w.save) },
            { id: 'hide', label: `Hide${n}`, keys: 'H', run: () => actOn(many, w.hide) },
            { id: 'applied', label: 'I applied', run: () => actOn(many, w.markApplied) },
            null,
            { id: 'posting', label: 'Open posting in a new tab', run: () => w.browse(j.applyUrl) },
            { id: 'outside', label: 'Open posting in your browser', run: () => w.external(j.applyUrl) },
            { id: 'copy', label: 'Copy link', run: () => void window.desktop?.copy(j.applyUrl) },
            null,
            { id: 'about', label: `Look up ${j.company}`, run: () => w.browse(`https://www.google.com/search?q=${encodeURIComponent(`${j.company} company`)}`) },
            { id: 'pay', label: 'Look up pay', run: () => w.browse(`https://www.google.com/search?q=${encodeURIComponent(`${j.company} ${j.title} salary`)}`) },
            { id: 'more', label: `Show only ${j.company}`, run: () => search.set(j.company) },
            { id: 'hideall', label: `Hide all from ${j.company}`, run: () => actOn(shown.filter(x => x.company === j.company), w.hide) },
        ]);
    };

    const sortBy = (c: (typeof COLUMNS)[number]) => change(f.sort !== c.key ? { sort: c.key, desc: !!c.desc } : f.desc === !!c.desc ? { desc: !c.desc } : { sort: 'rank', desc: true });
    const changed = JSON.stringify({ ...f, q: '', sort: 0, desc: 0 }) !== JSON.stringify({ ...DEFAULT_FILTERS, sort: 0, desc: 0 }) || !!search.q;
    const reset = () => { change({ ...DEFAULT_FILTERS, sort: f.sort, desc: f.desc }); search.set(''); };
    const allOn = shown.length > 0 && picked.length === shown.length;

    return (
        <div className="flex h-full min-h-0">
            {sidebar && (
                <SidePanel id="filters" side="left" width={250} min={190} max={420} label="Filters">
                    <FilterPanel jobs={jobs ?? []} f={filters} now={now} change={change} reset={changed ? reset : undefined} />
                </SidePanel>
            )}

            <section aria-label="Jobs" className="flex min-w-0 flex-1 flex-col">
                <div className="flex h-[35px] shrink-0 items-center gap-2 border-b border-wb-line px-2">
                    <div className="relative w-full max-w-[320px]">
                        <Icon name="search" size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-wb-faint" />
                        <input ref={searchBox} value={search.q} onChange={e => search.set(e.target.value)} placeholder="Filter: react austin -embedded" aria-label="Filter jobs by title, company or city. Put a minus in front of a word to leave it out."
                            onKeyDown={e => { if (e.key === 'Escape') search.set(''); if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); scroller.current?.focus(); } }}
                            className="wb-input h-[24px] w-full pl-7" />
                    </div>
                    <span className="shrink-0 tabular-nums text-wb-dim" aria-live="polite">{jobs ? `${shown.length.toLocaleString()} of ${jobs.length.toLocaleString()}` : ''}</span>
                    <div className="ml-auto flex shrink-0 items-center gap-1.5">
                        {picked.length > 0 ? <>
                            <span className="mr-1 text-white">{picked.length} checked</span>
                            <button className="wb-btn" onClick={() => actOn(picked, w.hide)}>Hide</button>
                            <button className="wb-btn" onClick={() => actOn(picked, w.save)}>Save</button>
                            <button className="wb-btn-primary" onClick={() => open(picked)}>Open {picked.length > MAX_OPEN ? `first ${MAX_OPEN}` : picked.length}</button>
                        </> : f.sort !== 'rank' && <button className="wb-btn" onClick={() => change({ sort: 'rank', desc: true })}>Sort by best match</button>}
                    </div>
                </div>

                <div className="grid h-[24px] shrink-0 items-center border-b border-wb-line bg-wb-side pr-[10px] text-[12px] text-wb-dim" style={GRID}>
                    <div className="flex justify-center"><input type="checkbox" className="wb-check" checked={allOn} aria-label="Check all shown" onChange={() => setChecked(allOn ? new Set() : new Set(shown.map(j => j.id)))} /></div>
                    {COLUMNS.map(c => (
                        <button key={c.key} onClick={() => sortBy(c)} title={`Sort by ${c.label.toLowerCase()}`} className={cx('flex h-full items-center gap-1 truncate px-2 text-left hover:text-white', f.sort === c.key && 'text-white')}>
                            {c.label}{f.sort === c.key && <Icon name="down" size={11} className={f.desc ? '' : 'rotate-180'} />}
                        </button>
                    ))}
                </div>

                <div ref={scroller} tabIndex={0} role="listbox" aria-label="Job list" aria-activedescendant={job ? `job-${job.id}` : undefined} onKeyDown={onKey} className="wb-list min-h-0 flex-1 overflow-y-scroll focus:outline-none">
                    {!jobs && <p className="p-6 text-wb-dim">{w.jobsError ? `Couldn’t load the jobs: ${w.jobsError}` : 'Loading jobs…'}</p>}
                    {jobs && !shown.length && (
                        <div className="p-6 text-wb-dim">
                            <p>{jobs.length ? 'No jobs match these filters.' : 'No jobs yet. AutoApply looks for new ones when it opens; the bottom bar shows its progress.'}</p>
                            {changed && jobs.length > 0 && <button className="wb-btn mt-3" onClick={reset}>Reset filters</button>}
                        </div>
                    )}
                    <div className="relative" style={{ height: rows.getTotalSize() }}>
                        {rows.getVirtualItems().map(v => {
                            const j = shown[v.index];
                            const on = j.id === job?.id;
                            return (
                                <div key={j.id} id={`job-${j.id}`} role="option" aria-selected={on} onClick={() => setCurrent(j.id)} onDoubleClick={() => open([j])} onContextMenu={e => { e.preventDefault(); rowMenu(j); }}
                                    className={cx('wb-row absolute inset-x-0 grid cursor-default items-center', on ? 'is-on' : 'hover:bg-wb-hover')} style={{ ...GRID, height: ROW, transform: `translateY(${v.start}px)` }}>
                                    <div className="flex justify-center" onDoubleClick={e => e.stopPropagation()}><input type="checkbox" tabIndex={-1} className="wb-check" checked={checked.has(j.id)} aria-label={`Check ${j.title}`} onClick={e => e.stopPropagation()} onChange={() => toggle(j.id)} /></div>
                                    <div className="flex items-center gap-1.5 px-2 tabular-nums" title={j.why.join(', ')}><span className={cx('h-1.5 w-1.5 rounded-full', j.fit >= 75 ? 'bg-emerald-400' : j.fit >= 55 ? 'bg-amber-300' : 'bg-wb-faint')} />{j.fit}</div>
                                    <div className="truncate px-2 text-white" title={j.title}>{j.title}</div>
                                    <div className="truncate px-2" title={j.company}>{j.company}</div>
                                    <div className="truncate px-2 text-wb-dim" title={place(j)}>{j.isLocal && <span className="mr-1 text-amber-300">Local</span>}{place(j)}</div>
                                    <div className="truncate px-2">{LEVEL_NAME[j.level]}</div>
                                    <div className={cx('truncate px-2', j.years == null ? 'text-wb-faint' : j.years >= 2 ? 'text-amber-300' : 'text-emerald-300')}>{yearsText(j)}</div>
                                    <div className="truncate px-2 text-wb-dim">{ago(j.postedAt, now)}</div>
                                    <div className={cx('truncate px-2', j.autoApply ? 'text-emerald-300' : 'text-wb-dim')}>{j.autoApply ? 'One page' : 'Steps'}</div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            <SidePanel id="details" side="right" width={372} min={280} max={720} label="Job details">
                {job ? <Details key={job.id} job={job} now={now} onOpen={() => open([job])} onSave={() => actOn([job], w.save)} onHide={() => actOn([job], w.hide)} onApplied={() => actOn([job], w.markApplied)} onExternal={() => w.external(job.applyUrl)} />
                    : <p className="p-4 text-wb-dim">Select a job to read about it.</p>}
            </SidePanel>
        </div>
    );
}

// ---------------------------------------------------------------------------------- filters

function FilterPanel({ jobs, f, now, change, reset }: { jobs: QueueJob[]; f: Filters; now: number; change: (c: Partial<Filters>) => void; reset?: () => void }) {
    const [allStates, setAllStates] = useState(false);
    const c = useMemo(() => ({
        levels: countFor(jobs, f, 'levels', j => [j.level], now),
        eligible: countFor(jobs, f, 'eligible', j => (j.ruledOut ? ['out'] : []), now).get('out') ?? 0,
        fields: countFor(jobs, f, 'fields', j => [j.field], now),
        states: countFor(jobs, f, 'states', j => j.states, now),
        place: countFor(jobs, f, 'place', placesOf, now),
        sources: countFor(jobs, f, 'sources', j => [sourceGroup(j.source)], now),
        apply: countFor(jobs, f, 'apply', j => ['any', j.autoApply ? 'fill' : 'site'], now),
        age: countFor(jobs, f, 'age', j => AGES.filter(([d]) => d == null || now - Date.parse(j.postedAt) <= d * 86_400_000).map(([d]) => String(d)), now),
        terms: countFor(jobs, f, 'terms', j => j.terms, now),
    }), [jobs, f, now]);
    const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
    const states = [...c.states].sort((a, b) => b[1] - a[1]);
    for (const s of f.states) if (!c.states.has(s)) states.push([s, 0]);
    const sources = [...new Map([...f.sources.map(s => [s, 0] as const), ...c.sources])].sort((a, b) => b[1] - a[1]);
    const few = states.filter(([s], i) => i < 8 || f.states.includes(s));
    const order = (t: string) => `${t.match(/20\d\d/)?.[0]}${['Winter', 'Spring', 'Summer', 'Fall'].findIndex(s => t.startsWith(s))}`;
    const terms = [...new Set([...c.terms.keys(), ...f.terms])].sort((a, b) => order(a).localeCompare(order(b)));

    return (
        <>
            <div className="flex h-[35px] shrink-0 items-center justify-between px-4 text-[12px] text-wb-dim">
                Filters{reset && <button onClick={reset} className="text-wb-link hover:underline">Reset</button>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-4">
                <Group title="Level">
                    {LEVELS.map(([k, label, hint]) => <Option key={k} label={label} title={hint} count={c.levels.get(k)} on={f.levels.includes(k)} onChange={() => change({ levels: flip(f.levels, k) })} />)}
                    <div className="my-1.5 mx-4 border-t border-wb-line" />
                    <Option label="Hide ones I can’t apply to" title="Current students only, graduate degree needed, or an active security clearance needed" count={c.eligible} on={f.eligible} onChange={() => change({ eligible: !f.eligible })} />
                </Group>
                <Group title="Location">
                    {([['ca', 'California'], ['bay', 'Bay Area'], ['local', 'Near Modesto'], ['remote', 'Remote'], ['any', 'Anywhere in the US']] as const).map(([k, label]) => <Option key={k} radio="place" label={label} count={c.place.get(k)} on={f.place === k} onChange={() => change({ place: k })} />)}
                </Group>
                <Group title="Posted">
                    {AGES.map(([d, label]) => <Option key={label} radio="age" label={label} count={c.age.get(String(d))} on={f.age === d} onChange={() => change({ age: d })} />)}
                </Group>
                <Group title="Form">
                    {([['any', 'Any'], ['fill', 'One page, no account'], ['site', 'Several steps or an account']] as const).map(([k, label]) => <Option key={k} radio="apply" label={label} count={c.apply.get(k)} on={f.apply === k} onChange={() => change({ apply: k })} />)}
                </Group>
                <Group title="Field">
                    {FIELDS.map(([k, label]) => <Option key={k} label={label} count={c.fields.get(k)} on={f.fields.includes(k)} onChange={() => change({ fields: flip(f.fields, k) })} />)}
                </Group>
                <Group title="State">
                    {(allStates ? states : few).map(([s, n]) => <Option key={s} label={s} count={n} on={f.states.includes(s)} onChange={() => change({ states: flip(f.states, s) })} />)}
                    {states.length > few.length && <button onClick={() => setAllStates(v => !v)} className="ml-4 mt-1 text-wb-link hover:underline">{allStates ? 'Show fewer' : `Show all ${states.length}`}</button>}
                </Group>
                <Group title="Found on">
                    {sources.map(([s, n]) => <Option key={s} label={sourceName(s)} count={n} on={f.sources.includes(s)} onChange={() => change({ sources: flip(f.sources, s) })} />)}
                </Group>
                {terms.length > 0 && <Group title="Internship term">
                    {terms.map(t => <Option key={t} label={t} count={c.terms.get(t)} on={f.terms.includes(t)} onChange={() => change({ terms: flip(f.terms, t) })} />)}
                </Group>}
            </div>
        </>
    );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
    const [open, setOpen] = useState(true);
    return (
        <section className="border-t border-wb-line">
            <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex h-[24px] w-full items-center gap-1 px-1 font-semibold text-wb-text hover:text-white">
                <Icon name={open ? 'down' : 'right'} size={14} />{title}
            </button>
            {open && <div className="pb-2">{children}</div>}
        </section>
    );
}

function Option({ label, count, on, onChange, radio, title }: { label: string; count?: number; on: boolean; onChange: () => void; radio?: string; title?: string }) {
    return (
        <label title={title} className={cx('flex h-[24px] cursor-pointer items-center gap-2 px-4 hover:bg-wb-hover', on ? 'text-white' : 'text-wb-text', !count && !on && 'opacity-60')}>
            <input type={radio ? 'radio' : 'checkbox'} name={radio} checked={on} onChange={onChange} className="wb-check" />
            <span className="truncate">{label}</span>
            <span className="ml-auto tabular-nums text-[12px] text-wb-faint">{(count ?? 0).toLocaleString()}</span>
        </label>
    );
}

// ---------------------------------------------------------------------------------- details

interface Detail { have?: string[]; missing?: string[]; html: string | null; salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null; department: string | null }
const cache = new Map<string, Detail>();

function Details({ job: j, now, onOpen, onSave, onHide, onApplied, onExternal }: { job: QueueJob; now: number; onOpen: () => void; onSave: () => void; onHide: () => void; onApplied: () => void; onExternal: () => void }) {
    const [d, setD] = useState<Detail | null>(cache.get(j.id) ?? null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (cache.has(j.id)) return;
        const stop = new AbortController();
        // Holding an arrow key flies past rows; only fetch the one you stop on.
        const t = setTimeout(() => {
            fetch(`/api/jobs/${j.id}/detail`, { signal: stop.signal }).then(r => (r.ok ? r.json() : Promise.reject(new Error()))).then((x: Detail) => { cache.set(j.id, x); setD(x); }).catch(() => { if (!stop.signal.aborted) setFailed(true); });
        }, 90);
        return () => { clearTimeout(t); stop.abort(); };
    }, [j.id]);

    const money = (n: number) => `${d?.salaryCurrency && d.salaryCurrency !== 'USD' ? `${d.salaryCurrency} ` : '$'}${n.toLocaleString()}`;
    const facts: Array<[string, React.ReactNode]> = [
        ['Match', `${j.fit} of 100${j.why.length ? `. ${j.why.join(', ')}` : ''}`],
        ...(d?.have?.length ? [['You have', d.have.join(', ')] as [string, string]] : []),
        ...(d?.missing?.length ? [['Also asks for', d.missing.join(', ')] as [string, string]] : []),
        ['Location', place(j)],
        ['Level', LEVEL_NAME[j.level]],
        ['Experience', j.years != null ? yearsText(j) : j.read ? 'Not stated in the posting' : 'AutoApply couldn’t read this posting, so check it yourself'],
        ...(j.terms.length ? [['Term', j.terms.join(', ')] as [string, string]] : []),
        ...(d?.salaryMin || d?.salaryMax ? [['Pay', [d.salaryMin, d.salaryMax].filter((n): n is number => !!n).map(money).join(' to ')] as [string, string]] : []),
        ...(d?.department ? [['Team', d.department] as [string, string]] : []),
        ['Posted', ago(j.postedAt, now)],
        ['Found on', sourceName(j.source)],
    ];
    return (
        <div className="flex h-full min-h-0 flex-col">
            <div className="shrink-0 border-b border-wb-line p-4">
                <h1 className="select-text text-[16px] font-semibold leading-snug text-white">{j.title}</h1>
                <p className="mt-0.5 select-text text-wb-text">{j.company}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                    <button onClick={onOpen} className="wb-btn-primary">Fill in application</button>
                    <button onClick={onSave} className="wb-btn" title="Save for later (S)">Save</button>
                    <button onClick={onHide} className="wb-btn" title="Not interested (H)">Hide</button>
                    <button onClick={onApplied} className="wb-btn" title="Count it as applied">I applied</button>
                    <button onClick={onExternal} className="wb-btn px-1.5" title="Open in your browser" aria-label="Open in your browser"><Icon name="external" size={14} /></button>
                </div>
            </div>
            <div className="min-h-0 flex-1 select-text overflow-y-auto p-4">
                {j.ruledOut && <p className="mb-3 border-l-2 border-amber-400 bg-amber-400/10 px-3 py-1.5 text-amber-200">{j.ruledOut}</p>}
                <dl className="mb-4 grid grid-cols-[84px_1fr] gap-x-3 gap-y-1">{facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-wb-faint">{k}</dt><dd>{v}</dd></div>)}</dl>
                {d?.html ? <div className="wb-doc border-t border-wb-line pt-4" dangerouslySetInnerHTML={{ __html: d.html }} />
                    : <p className="border-t border-wb-line pt-4 text-wb-dim">{failed ? 'Couldn’t load the description.' : d ? 'No description available here. Open the application to read it on the company’s site.' : 'Loading…'}</p>}
            </div>
        </div>
    );
}
