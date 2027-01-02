/** The job list's filters, kept free of React so they can be tested. */
import type { QueueJob } from '@/lib/queue/today';
import type { Field, Level } from '@/lib/filter/eligibility';

export type SortKey = 'rank' | 'title' | 'company' | 'location' | 'level' | 'years' | 'posted' | 'apply' | 'fit';
export interface Filters {
    q: string;
    levels: Level[];
    eligible: boolean;
    place: 'any' | 'ca' | 'bay' | 'local' | 'remote';
    states: string[];
    fields: Field[];
    age: number | null;
    apply: 'any' | 'fill' | 'site';
    terms: string[];
    sources: string[];
    sort: SortKey;
    desc: boolean;
}

export const DEFAULT_FILTERS: Filters = {
    q: '', levels: ['internship', 'newgrad', 'entry'], eligible: true, place: 'ca', states: [], fields: [], age: null, apply: 'any', terms: [], sources: [], sort: 'rank', desc: true,
};

export const LEVELS: Array<[Level, string, string]> = [
    ['internship', 'Internship', 'Internships and co-ops'],
    ['newgrad', 'New grad', 'The title or a new-grad list says so'],
    ['entry', 'Entry level', 'Junior and associate roles, or 0 to 1 year asked for'],
    ['unstated', 'Not stated', 'The posting never says how much experience it wants'],
    ['experienced', '2+ years', 'The posting asks for 2 or 3 years'],
];
export const LEVEL_NAME = Object.fromEntries(LEVELS.map(([k, name]) => [k, name])) as Record<Level, string>;
export const FIELDS: Array<[Field, string]> = [
    ['software', 'Software'], ['ai', 'AI and machine learning'], ['data', 'Data'], ['embedded', 'Embedded and robotics'],
    ['infra', 'Cloud and infrastructure'], ['security', 'Security'], ['it', 'IT'], ['other', 'Other'],
];
export const AGES: Array<[number | null, string]> = [[null, 'Any time'], [1, 'Past day'], [3, 'Past 3 days'], [7, 'Past week'], [30, 'Past month']];

const SOURCE_NAMES: Record<string, string> = {
    linkedin: 'LinkedIn', indeed: 'Indeed', ziprecruiter: 'ZipRecruiter', wellfound: 'Wellfound', handshake: 'Handshake', glassdoor: 'Glassdoor', dice: 'Dice', google: 'Google Jobs',
    workday: 'Workday employers', amazon: 'Amazon', workable: 'Workable', himalayas: 'Himalayas', yc: 'Y Combinator', builtin: 'Built In', local: 'Modesto-area employers', web: 'Added by you',
};
/** Simplify and the second community list are one thing to a reader. */
export const sourceGroup = (s: string) => (s === 'simplify' || s === 'community' ? 'lists' : s);
export const sourceName = (s: string) => ({ ats: 'Company job boards', lists: 'New-grad and intern lists' })[sourceGroup(s)] ?? SOURCE_NAMES[s] ?? s;

/** Every location choice a job falls under. */
export function placesOf(j: QueueJob): Array<Filters['place']> {
    return ['any', ...(j.region === 'bay' || j.region === 'ca' ? ['ca' as const] : []), ...(j.region === 'bay' ? ['bay' as const] : []), ...(j.isLocal ? ['local' as const] : []), ...(j.remote || /remote/i.test(j.location ?? '') ? ['remote' as const] : [])];
}

const DAY = 86_400_000;
type Group = 'q' | 'levels' | 'eligible' | 'place' | 'states' | 'fields' | 'age' | 'apply' | 'terms' | 'sources';

function tests(f: Filters, now: number): Record<Group, (j: QueueJob) => boolean> {
    const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
    const want = words.filter(w => !w.startsWith('-'));
    const avoid = words.filter(w => w.startsWith('-') && w.length > 1).map(w => w.slice(1));
    return {
        q: j => {
            if (!words.length) return true;
            const text = `${j.title} ${j.company} ${j.location ?? ''}`.toLowerCase();
            return want.every(w => text.includes(w)) && !avoid.some(w => text.includes(w));
        },
        levels: j => !f.levels.length || f.levels.includes(j.level),
        eligible: j => !f.eligible || !j.ruledOut,
        place: j => placesOf(j).includes(f.place),
        sources: j => !f.sources.length || f.sources.includes(sourceGroup(j.source)),
        states: j => !f.states.length || j.states.some(s => f.states.includes(s)),
        fields: j => !f.fields.length || f.fields.includes(j.field),
        age: j => f.age == null || now - Date.parse(j.postedAt) <= f.age * DAY,
        apply: j => f.apply === 'any' || j.autoApply === (f.apply === 'fill'),
        // A term only says something about internships; other jobs are left alone.
        terms: j => !f.terms.length || (j.level === 'internship' && j.terms.some(t => f.terms.includes(t))),
    };
}

const LEVEL_ORDER = Object.fromEntries(LEVELS.map(([k], i) => [k, i]));
const SORTS: Record<SortKey, (a: QueueJob, b: QueueJob) => number> = {
    rank: (a, b) => a.rank - b.rank,
    fit: (a, b) => a.fit - b.fit,
    title: (a, b) => a.title.localeCompare(b.title),
    company: (a, b) => a.company.localeCompare(b.company),
    location: (a, b) => (a.location ?? '~').localeCompare(b.location ?? '~'),
    level: (a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level],
    years: (a, b) => (a.years ?? 99) - (b.years ?? 99),
    posted: (a, b) => Date.parse(a.postedAt) - Date.parse(b.postedAt),
    apply: (a, b) => Number(b.autoApply) - Number(a.autoApply),
};

export function applyFilters(jobs: QueueJob[], f: Filters, now: number): QueueJob[] {
    const all = Object.values(tests(f, now));
    const dir = f.desc ? -1 : 1;
    return jobs.filter(j => all.every(t => t(j))).sort((a, b) => dir * SORTS[f.sort](a, b) || b.rank - a.rank);
}

/** How many jobs each choice would show, given every other filter. */
export function countFor(jobs: QueueJob[], f: Filters, group: Group, valuesOf: (j: QueueJob) => string[], now: number): Map<string, number> {
    const others = Object.entries(tests(f, now)).filter(([g]) => g !== group).map(([, t]) => t);
    const counts = new Map<string, number>();
    for (const j of jobs) if (others.every(t => t(j))) for (const v of valuesOf(j)) counts.set(v, (counts.get(v) ?? 0) + 1);
    return counts;
}
