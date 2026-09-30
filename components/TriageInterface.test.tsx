// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TriageInterface, { type TriageJob } from './TriageInterface';

// jsdom has no real layout engine, so @tanstack/react-virtual's ResizeObserver-based
// measurement never resolves a usable viewport size there. What this suite actually
// needs to test is selection/id-binding correctness (Bug 1), not virtualizer layout
// math, so the hook is replaced with a simple non-windowed version: every job renders
// as one "virtual item" at the size the component expects.
const ROW_HEIGHT = 72;
vi.mock('@tanstack/react-virtual', () => ({
    useVirtualizer: (opts: { count: number; getItemKey?: (i: number) => string | number }) => ({
        getVirtualItems: () => Array.from({ length: opts.count }, (_, i) => ({
            index: i,
            key: opts.getItemKey ? opts.getItemKey(i) : i,
            start: i * ROW_HEIGHT,
            size: ROW_HEIGHT,
        })),
        getTotalSize: () => opts.count * ROW_HEIGHT,
        scrollToIndex: () => {},
    }),
}));

function makeJob(overrides: Partial<TriageJob> & { id: string }): TriageJob {
    return {
        title: `Job ${overrides.id}`,
        companyId: `company-${overrides.id}`,
        companyName: `Company ${overrides.id}`,
        location: 'Remote',
        remote: true,
        applyUrl: `https://example.test/apply/${overrides.id}`,
        postedAt: '2026-07-20T00:00:00.000Z',
        firstSeenAt: '2026-07-20T00:00:00.000Z',
        hasRealPostedDate: true,
        descriptionHtml: null,
        descriptionText: `Description for ${overrides.id}`,
        heuristicScore: 50,
        llmScore: null,
        llmReason: null,
        status: 'NEW',
        ...overrides,
    };
}

const STATS = { newToday: 0, remaining: 3, shortlisted: 0, appliedThisWeek: 0 };

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function renderList(jobs: TriageJob[]) {
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({ success: true }), { status: 200 })));
    vi.stubGlobal('open', vi.fn());
    return render(<TriageInterface initialJobs={jobs} stats={STATS} hasResume={false} initialKeywords={[]} />);
}

describe('TriageInterface selection', () => {
    it('detail pane apply link matches the clicked (non-first) job, not an adjacent one', async () => {
        const user = userEvent.setup();
        const jobs = [makeJob({ id: 'a' }), makeJob({ id: 'b' }), makeJob({ id: 'c' })];
        renderList(jobs);

        const rowB = screen.getByText('Job b');
        await user.click(rowB);

        const applyLink = await screen.findByRole('link', { name: /apply/i });
        expect(applyLink).toHaveAttribute('href', 'https://example.test/apply/b');

        const heading = screen.getByRole('heading', { level: 2 });
        expect(within(heading).getByText('Job b')).toBeInTheDocument();
    });

    it('clicking a row does not bind the detail pane to its neighbor (off-by-one regression)', async () => {
        const user = userEvent.setup();
        const jobs = [makeJob({ id: 'a' }), makeJob({ id: 'b' }), makeJob({ id: 'c' })];
        renderList(jobs);

        await user.click(screen.getByText('Job c'));
        expect(await screen.findByRole('link', { name: /apply/i })).toHaveAttribute('href', 'https://example.test/apply/c');

        await user.click(screen.getByText('Job a'));
        expect(await screen.findByRole('link', { name: /apply/i })).toHaveAttribute('href', 'https://example.test/apply/a');

        await user.click(screen.getByText('Job b'));
        expect(await screen.findByRole('link', { name: /apply/i })).toHaveAttribute('href', 'https://example.test/apply/b');
    });

    it('clicking Apply on a non-first selected job posts a review for that same job id', async () => {
        const user = userEvent.setup();
        const jobs = [makeJob({ id: 'a' }), makeJob({ id: 'b' }), makeJob({ id: 'c' })];
        const fetchSpy = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({ success: true }), { status: 200 }));
        vi.stubGlobal('fetch', fetchSpy);
        vi.stubGlobal('open', vi.fn());
        render(<TriageInterface initialJobs={jobs} stats={STATS} hasResume={false} initialKeywords={[]} />);

        await user.click(screen.getByText('Job b'));
        const applyLink = await screen.findByRole('link', { name: /apply/i });
        expect(applyLink).toHaveAttribute('href', 'https://example.test/apply/b');

        await user.click(applyLink);

        const reviewCall = fetchSpy.mock.calls.find(call => String(call[0]).includes('/review'));
        expect(reviewCall).toBeDefined();
        expect(String(reviewCall![0])).toBe('/api/jobs/b/review');
    });

    it('keyboard j moves selection by job id -- pressing o after j applies to the newly-selected job, not the original', async () => {
        const jobs = [makeJob({ id: 'a' }), makeJob({ id: 'b' }), makeJob({ id: 'c' })];
        const fetchSpy = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({ success: true }), { status: 200 }));
        vi.stubGlobal('fetch', fetchSpy);
        vi.stubGlobal('open', vi.fn());
        render(<TriageInterface initialJobs={jobs} stats={STATS} hasResume={false} initialKeywords={[]} />);

        const user = userEvent.setup();
        await user.keyboard('j'); // a -> b

        const applyLink = await screen.findByRole('link', { name: /apply/i });
        expect(applyLink).toHaveAttribute('href', 'https://example.test/apply/b');

        await user.keyboard('o');
        const reviewCall = fetchSpy.mock.calls.find(call => String(call[0]).includes('/review'));
        expect(String(reviewCall![0])).toBe('/api/jobs/b/review');
    });
});
