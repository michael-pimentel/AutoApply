import { describe, expect, it } from 'vitest';
import type { QueueJob } from '@/lib/queue/today';
import { applyFilters, countFor, DEFAULT_FILTERS as START } from './filters';

const DEFAULT_FILTERS = { ...START, place: 'any' as const };

const now = Date.parse('2027-01-01T12:00:00Z');
const job = (id: string, over: Partial<QueueJob> = {}): QueueJob => ({
    id, title: 'Software Engineer', company: 'Acme', location: 'Austin, TX', remote: false, applyUrl: 'https://x', applyAts: 'LEVER', autoApply: true, isLocal: false,
    states: ['TX'], level: 'newgrad', field: 'software', years: null, read: true, terms: [], ruledOut: null, postedAt: '2026-12-31T12:00:00Z', rank: 50, fit: 50, why: [], region: 'other', source: 'ats', ...over,
});
const ids = (jobs: QueueJob[]) => jobs.map(j => j.id).join('');
const all = [
    job('a'), job('b', { level: 'experienced', years: 3 }), job('c', { level: 'unstated' }),
    job('d', { level: 'internship', terms: ['Summer 2027'], ruledOut: 'Current students only' }),
    job('e', { level: 'internship', terms: ['Summer 2027'], title: 'Data Intern', field: 'data', states: ['CA'], location: 'Modesto, CA', region: 'ca', isLocal: true, rank: 90 }),
    job('f', { level: 'entry', years: 1, autoApply: false, postedAt: '2026-12-01T12:00:00Z', rank: 10 }),
];

describe('job filters', () => {
    it('starts with California', () => {
        const more = [...all, job('g', { region: 'bay', location: 'San Jose, CA' }), job('h', { region: 'remote', remote: true })];
        expect(ids(applyFilters(more, START, now))).toBe('eg');
        expect(ids(applyFilters(more, { ...START, place: 'bay' }, now))).toBe('g');
        expect(ids(applyFilters(more, { ...START, place: 'remote' }, now))).toBe('h');
    });
    it('starts with only jobs you could get: no 2+ years, nothing that rules you out', () => {
        expect(ids(applyFilters(all, DEFAULT_FILTERS, now))).toBe('eaf');
    });
    it('searches every word, and leaves out -words', () => {
        expect(ids(applyFilters(all, { ...DEFAULT_FILTERS, q: 'acme data' }, now))).toBe('e');
        expect(ids(applyFilters(all, { ...DEFAULT_FILTERS, q: '-intern' }, now))).toBe('af');
    });
    it('combines filters', () => {
        expect(ids(applyFilters(all, { ...DEFAULT_FILTERS, age: 7, apply: 'fill', states: ['TX'] }, now))).toBe('a');
        expect(ids(applyFilters(all, { ...DEFAULT_FILTERS, place: 'local' }, now))).toBe('e');
        expect(ids(applyFilters(all, { ...DEFAULT_FILTERS, terms: ['Summer 2027'] }, now))).toBe('e');
    });
    it('sorts both ways', () => {
        expect(ids(applyFilters(all, { ...DEFAULT_FILTERS, sort: 'posted', desc: false }, now))[0]).toBe('f');
        expect(ids(applyFilters(all, { ...DEFAULT_FILTERS, sort: 'title', desc: false }, now))[0]).toBe('e');
    });
    it('counts a choice as if it were picked', () => {
        const counts = countFor(all, DEFAULT_FILTERS, 'levels', j => [j.level], now);
        expect(Object.fromEntries(counts)).toEqual({ newgrad: 1, experienced: 1, unstated: 1, internship: 1, entry: 1 });
    });
});
