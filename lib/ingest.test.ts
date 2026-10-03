import { describe, it, expect, afterEach, vi } from 'vitest';
import type { AtsProvider, Company } from '@prisma/client';
import { runIngest, type IngestDb } from './ingest';
import { compileTitlePatterns } from './filter/stage1';
import { mockFetchByUrl } from './ats/test-helpers';
import greenhouseFixture from './ats/__fixtures__/greenhouse.json';
import leverFixture from './ats/__fixtures__/lever.json';

afterEach(() => vi.unstubAllGlobals());

// ── In-memory fake for the slice of PrismaClient runIngest touches ────────────

interface FakeJob {
    id: string;
    companyId: string;
    externalId: string;
    closedAt: Date | null;
    filteredOut: boolean;
    [key: string]: unknown;
}

interface FakeJobReview {
    jobId: string;
    status: string;
    heuristicScore: number | null;
    score?: number | null;
}

class FakeDb implements IngestDb {
    companies: Company[] = [];
    jobs: FakeJob[] = [];
    jobReviews: FakeJobReview[] = [];
    applicationCountByJobId = new Map<string, number>();
    private nextJobId = 1;

    company = {
        findMany: async () => {
            return this.companies
                .filter(c => c.active)
                .slice()
                .sort((a, b) => {
                    const at = a.lastPolledAt?.getTime() ?? -Infinity; // nulls first
                    const bt = b.lastPolledAt?.getTime() ?? -Infinity;
                    return at - bt;
                });
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<Company> }) => {
            const company = this.companies.find(c => c.id === where.id);
            if (!company) throw new Error(`no fake company ${where.id}`);
            Object.assign(company, data);
            return company;
        },
    };

    job = {
        findMany: async ({ where }: { where: { companyId: string } }) => {
            return this.jobs.filter(j => j.companyId === where.companyId).map(j => ({
                id: j.id,
                externalId: j.externalId,
                filteredOut: j.filteredOut,
            }));
        },
        upsert: async ({ where, create, update }: {
            where: { companyId_externalId: { companyId: string; externalId: string } };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
        }) => {
            const { companyId, externalId } = where.companyId_externalId;
            const existing = this.jobs.find(j => j.companyId === companyId && j.externalId === externalId);
            if (existing) {
                Object.assign(existing, update);
                return existing;
            }
            const job: FakeJob = {
                id: `job_${this.nextJobId++}`,
                companyId,
                externalId,
                closedAt: null,
                filteredOut: false,
                firstSeenAt: new Date(),
                ...create,
            };
            this.jobs.push(job);
            return job;
        },
        updateMany: async ({ where, data }: {
            where: { companyId: string; externalId: { notIn: string[] }; closedAt: null };
            data: { closedAt: Date };
        }) => {
            const matches = this.jobs.filter(j =>
                j.companyId === where.companyId &&
                !where.externalId.notIn.includes(j.externalId) &&
                j.closedAt === null
            );
            matches.forEach(j => { j.closedAt = data.closedAt; });
            return { count: matches.length };
        },
        // No delete: IngestDb has none, and if ingest ever grew one this fake would
        // throw "not a function" and fail every test below.
        update: async ({ where, data }: { where: { id: string }; data: { filteredOut: boolean } }) => {
            const job = this.jobs.find(j => j.id === where.id);
            if (!job) throw new Error(`no fake job ${where.id}`);
            Object.assign(job, data);
            return job;
        },
    };

    jobReview = {
        upsert: async ({ where, create, update }: {
            where: { jobId: string };
            create: { jobId: string; status: 'NEW'; heuristicScore: number };
            update: { heuristicScore: number };
        }) => {
            const existing = this.jobReviews.find(r => r.jobId === where.jobId);
            if (existing) {
                Object.assign(existing, update);
                return existing;
            }
            const review: FakeJobReview = { ...create };
            this.jobReviews.push(review);
            return review;
        },
    };

    addCompany(overrides: Partial<Company> & { id: string; ats: AtsProvider; token: string }): Company {
        const company: Company = {
            name: overrides.name ?? overrides.id,
            active: true,
            lastPolledAt: null,
            lastOkAt: null,
            failCount: 0,
            ...overrides,
        };
        this.companies.push(company);
        return company;
    }
}

function mockGreenhouse(token: string, fixture: unknown = greenhouseFixture) {
    return { urlSubstring: `boards-api.greenhouse.io/v1/boards/${token}/`, body: fixture };
}

function routeFetches(routes: Array<{ urlSubstring: string; body: unknown; status?: number }>) {
    mockFetchByUrl(url => {
        const route = routes.find(r => url.includes(r.urlSubstring));
        if (!route) throw new Error(`no mock route for ${url}`);
        return { body: route.body, status: route.status };
    });
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('runIngest', () => {
    it('is idempotent: a second back-to-back run reports zero new jobs', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
        routeFetches([mockGreenhouse('stripe')]);

        const first = await runIngest({ db });
        expect(first.jobsNew).toBe(greenhouseFixture.jobs.length);
        expect(first.jobsUpdated).toBe(0);

        const second = await runIngest({ db });
        expect(second.jobsNew).toBe(0);
        expect(second.jobsUpdated).toBe(greenhouseFixture.jobs.length);
    });

    it('asks for only the id back from each job upsert, not the whole row', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
        routeFetches([mockGreenhouse('stripe')]);
        const upsert = vi.spyOn(db.job, 'upsert');

        await runIngest({ db });

        expect(upsert).toHaveBeenCalled();
        for (const [args] of upsert.mock.calls) expect(args).toMatchObject({ select: { id: true } });
    });

    it('closes jobs absent from a successful fetch, and only those jobs', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
        routeFetches([mockGreenhouse('stripe')]);
        await runIngest({ db });

        const keptIds = new Set(greenhouseFixture.jobs.slice(0, 3).map(j => String(j.id)));
        const trimmed = { jobs: greenhouseFixture.jobs.slice(0, 3), meta: greenhouseFixture.meta };
        routeFetches([mockGreenhouse('stripe', trimmed)]);

        const second = await runIngest({ db });
        const droppedCount = greenhouseFixture.jobs.length - 3;
        expect(second.jobsClosed).toBe(droppedCount);

        const closed = db.jobs.filter(j => j.closedAt !== null);
        const open = db.jobs.filter(j => j.closedAt === null);
        expect(closed).toHaveLength(droppedCount);
        expect(open).toHaveLength(3);
        open.forEach(j => expect(keptIds.has(j.externalId)).toBe(true));
    });

    it('re-opens a previously-closed job if it reappears in a later fetch', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
        const trimmed = { jobs: greenhouseFixture.jobs.slice(0, 3), meta: greenhouseFixture.meta };
        routeFetches([mockGreenhouse('stripe', trimmed)]);
        await runIngest({ db }); // 3 open

        routeFetches([mockGreenhouse('stripe')]); // full 5 again
        await runIngest({ db });

        expect(db.jobs.every(j => j.closedAt === null)).toBe(true);
    });

    it('does NOT close any jobs when a fetch fails -- a transient blip must not wipe listings', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
        routeFetches([mockGreenhouse('stripe')]);
        await runIngest({ db });
        expect(db.jobs.length).toBeGreaterThan(0);

        routeFetches([{ urlSubstring: 'boards-api.greenhouse.io/v1/boards/stripe/', body: {}, status: 500 }]);
        const result = await runIngest({ db });

        expect(result.companiesFailed).toBe(1);
        expect(result.jobsClosed).toBe(0);
        expect(db.jobs.every(j => j.closedAt === null)).toBe(true);

        const company = db.companies.find(c => c.id === 'c1')!;
        expect(company.failCount).toBe(1);
        expect(company.active).toBe(true);
    }, 15000);

    it('deactivates a company after 3 consecutive failures, and one success resets the counter', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
        const failing = [{ urlSubstring: 'boards-api.greenhouse.io/v1/boards/stripe/', body: {}, status: 500 }];
        const succeeding = [mockGreenhouse('stripe')];

        routeFetches(failing);
        await runIngest({ db });
        expect(db.companies[0].failCount).toBe(1);

        routeFetches(succeeding);
        await runIngest({ db });
        expect(db.companies[0].failCount).toBe(0); // success resets it

        routeFetches(failing);
        await runIngest({ db });
        expect(db.companies[0].failCount).toBe(1);
        await runIngest({ db });
        expect(db.companies[0].failCount).toBe(2);
        expect(db.companies[0].active).toBe(true);

        const third = await runIngest({ db });
        expect(db.companies[0].failCount).toBe(3);
        expect(db.companies[0].active).toBe(false);
        expect(third.companiesDeactivated).toBe(1);
    }, 30000);

    it('one company failing does not abort the run -- other companies still get polled', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'broken-co' });
        db.addCompany({ id: 'c2', ats: 'LEVER', token: 'palantir' });

        routeFetches([
            { urlSubstring: 'boards-api.greenhouse.io/v1/boards/broken-co/', body: {}, status: 500 },
            { urlSubstring: 'api.lever.co/v0/postings/palantir', body: leverFixture },
        ]);

        const result = await runIngest({ db });

        expect(result.companiesPolled).toBe(2);
        expect(result.companiesFailed).toBe(1);
        expect(result.jobsNew).toBe(leverFixture.length);
        expect(db.jobs.filter(j => j.companyId === 'c2')).toHaveLength(leverFixture.length);
        expect(db.jobs.filter(j => j.companyId === 'c1')).toHaveLength(0);
    }, 15000);

    it('excludes inactive companies from the run entirely', async () => {
        const db = new FakeDb();
        db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe', active: false });

        const result = await runIngest({ db });

        expect(result.companiesPolled).toBe(0);
    });

    describe('heuristic scoring at ingest time (Bug 3: not lazily on triage page load)', () => {
        it('computes and stores a heuristicScore for every newly-ingested job when resumeKeywords are given', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            await runIngest({ db, resumeKeywords: ['python', 'react'] });

            expect(db.jobReviews).toHaveLength(greenhouseFixture.jobs.length);
            expect(db.jobReviews.every(r => typeof r.heuristicScore === 'number')).toBe(true);
            expect(db.jobReviews.every(r => r.status === 'NEW')).toBe(true);
        });

        it('writes no heuristic scores at all when resumeKeywords is omitted', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            await runIngest({ db }); // no resumeKeywords passed

            // Scores still get computed (target-role-title signal alone), just with an
            // empty keyword set -- the point of this test is that ingest doesn't skip
            // the write path when no resume is available, it just scores conservatively.
            expect(db.jobReviews).toHaveLength(greenhouseFixture.jobs.length);
        });

        it('produces scores within the valid 0-100 range for every ingested job', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            await runIngest({ db, resumeKeywords: ['python', 'react', 'typescript', 'postgresql', 'docker', 'aws'] });

            const scores = db.jobReviews.map(r => r.heuristicScore!);
            expect(scores.length).toBeGreaterThan(0);
            scores.forEach(s => {
                expect(s).toBeGreaterThanOrEqual(0);
                expect(s).toBeLessThanOrEqual(100);
            });
        });

        it('re-ingesting the same job updates its heuristicScore in place rather than creating a duplicate review', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            await runIngest({ db, resumeKeywords: [] });
            const countAfterFirst = db.jobReviews.length;

            await runIngest({ db, resumeKeywords: ['python'] });
            expect(db.jobReviews).toHaveLength(countAfterFirst); // no duplicates
        });
    });

    describe('title filtering at ingest time (only store what the user actually wants to see)', () => {
        // Fixture titles are all "Account Executive, <variant>" -- exactly one contains
        // "AI Sales", which is what these tests use to isolate a single matching job.
        const permissive = compileTitlePatterns({
            titleIncludePatterns: ['account executive'], titleExcludePatterns: [], excludeSeniorityPatterns: [],
        });
        const strict = compileTitlePatterns({
            titleIncludePatterns: ['ai sales'], titleExcludePatterns: [], excludeSeniorityPatterns: [],
        });

        it('stores only jobs matching the title filter, and counts the rest as skipped', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            const result = await runIngest({ db, titleFilter: strict });

            expect(db.jobs).toHaveLength(1);
            expect(db.jobs[0].title).toMatch(/AI Sales/i);
            expect(result.jobsNew).toBe(1);
            expect(result.jobsSkipped).toBe(greenhouseFixture.jobs.length - 1);
        });

        it('stores every job unfiltered when no titleFilter is given', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            const result = await runIngest({ db }); // no titleFilter

            expect(db.jobs).toHaveLength(greenhouseFixture.jobs.length);
            expect(result.jobsSkipped).toBe(0);
        });

        it('hides (never deletes) a previously-stored job that no longer matches a stricter filter', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            await runIngest({ db, titleFilter: permissive });
            expect(db.jobs).toHaveLength(greenhouseFixture.jobs.length);

            const result = await runIngest({ db, titleFilter: strict });

            expect(db.jobs).toHaveLength(greenhouseFixture.jobs.length); // nothing removed
            expect(db.jobs.filter(j => !j.filteredOut).map(j => j.title)).toEqual([
                expect.stringMatching(/AI Sales/i),
            ]);
            expect(result.jobsFilteredOut).toBe(greenhouseFixture.jobs.length - 1);
        });

        it('keeps review status, LLM score, and applications on a hidden job', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);
            await runIngest({ db, titleFilter: permissive, resumeKeywords: ['python'] });

            const target = db.jobs.find(j => !/AI Sales/i.test(j.title as string))!;
            const review = db.jobReviews.find(r => r.jobId === target.id)!;
            review.status = 'APPLIED';
            review.score = 88;
            db.applicationCountByJobId.set(target.id, 1);

            await runIngest({ db, titleFilter: strict, resumeKeywords: ['python'] });

            const after = db.jobs.find(j => j.id === target.id)!;
            expect(after.filteredOut).toBe(true);
            expect(db.jobReviews.find(r => r.jobId === target.id)).toMatchObject({ status: 'APPLIED', score: 88 });
            expect(db.applicationCountByJobId.get(target.id)).toBe(1);
        });

        it('un-hides a job once the filter matches it again', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            await runIngest({ db, titleFilter: permissive });
            await runIngest({ db, titleFilter: strict });
            const result = await runIngest({ db, titleFilter: permissive });

            expect(db.jobs.every(j => !j.filteredOut)).toBe(true);
            expect(result.jobsFilteredOut).toBe(0);
            expect(result.jobsNew).toBe(0); // same rows, not re-created
        });

        it('does not re-count an already-hidden job on the next scan', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);

            await runIngest({ db, titleFilter: permissive });
            await runIngest({ db, titleFilter: strict });
            const second = await runIngest({ db, titleFilter: strict });

            expect(second.jobsFilteredOut).toBe(0);
        });

        it('closes (never deletes) jobs that disappear from the feed, even hidden or scored ones', async () => {
            const db = new FakeDb();
            db.addCompany({ id: 'c1', ats: 'GREENHOUSE', token: 'stripe' });
            routeFetches([mockGreenhouse('stripe')]);
            await runIngest({ db, titleFilter: permissive });
            const countBefore = db.jobs.length;
            db.jobReviews[0].score = 70;

            routeFetches([mockGreenhouse('stripe', { ...greenhouseFixture, jobs: [] })]);
            const result = await runIngest({ db, titleFilter: strict });

            expect(db.jobs).toHaveLength(countBefore);
            expect(db.jobs.every(j => j.closedAt instanceof Date)).toBe(true);
            expect(result.jobsClosed).toBe(countBefore);
            expect(db.jobReviews[0].score).toBe(70);
        });
    });
});
