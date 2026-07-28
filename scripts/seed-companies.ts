/**
 * Seeds the Company table by running every registered source in lib/sources/,
 * deduping (provider, token) pairs across all of them, and upserting the result.
 *
 * Usage: npx tsx scripts/seed-companies.ts
 */
import 'dotenv/config';
import type { AtsProvider } from '@prisma/client';
import { db } from '../lib/db/db';
import { fetchJobs } from '../lib/ats';
import { humanizeToken } from '../lib/ats/detect';
import { COMPANY_SOURCES } from '../lib/sources';
import type { SeedToken } from '../lib/sources';

const VALIDATION_SAMPLE_SIZE = 10;
const VALIDATION_CONCURRENCY = 3;

function dedupe(tokens: SeedToken[]): { unique: SeedToken[]; duplicatesCollapsed: number } {
    const seen = new Map<string, SeedToken>();
    for (const t of tokens) {
        seen.set(`${t.provider}:${t.token}`, t);
    }
    return { unique: [...seen.values()], duplicatesCollapsed: tokens.length - seen.size };
}

async function upsertCompany(token: SeedToken): Promise<void> {
    await db.company.upsert({
        where: { ats_token: { ats: token.provider, token: token.token } },
        create: {
            name: token.companyName ?? humanizeToken(token.token),
            ats: token.provider,
            token: token.token,
            active: true,
            failCount: 0,
        },
        // Never touch an existing row's health-check state (active/failCount) --
        // that's Phase 4 ingest's job, not the seeder's.
        update: {},
    });
}

function pickRandomSample<T>(items: T[], size: number): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, size);
}

async function validateSample(companies: { ats: AtsProvider; token: string; name: string }[]): Promise<void> {
    const sample = pickRandomSample(companies, Math.min(VALIDATION_SAMPLE_SIZE, companies.length));

    console.log(`\nValidating a random sample of ${sample.length} seeded companies against the live adapters...`);

    let jobs = 0;
    let empty = 0;
    let errors = 0;
    const details: string[] = [];

    let next = 0;
    async function worker(): Promise<void> {
        while (true) {
            const i = next++;
            if (i >= sample.length) return;
            const company = sample[i];
            try {
                const result = await fetchJobs(company);
                if (result.length > 0) {
                    jobs++;
                    details.push(`  OK    ${company.ats.padEnd(16)} ${company.token.padEnd(30)} ${result.length} jobs`);
                } else {
                    empty++;
                    details.push(`  EMPTY ${company.ats.padEnd(16)} ${company.token.padEnd(30)} 0 jobs`);
                }
            } catch (err) {
                errors++;
                const msg = err instanceof Error ? err.message : String(err);
                details.push(`  ERROR ${company.ats.padEnd(16)} ${company.token.padEnd(30)} ${msg.slice(0, 80)}`);
            }
        }
    }

    await Promise.all(Array.from({ length: VALIDATION_CONCURRENCY }, () => worker()));

    details.sort().forEach(line => console.log(line));

    console.log('\n--- Validation hit rate ---');
    console.log(`  Returned jobs: ${jobs}/${sample.length}`);
    console.log(`  Returned empty (0 jobs, no error): ${empty}/${sample.length}`);
    console.log(`  Errored: ${errors}/${sample.length}`);
}

async function main() {
    console.log(`Running ${COMPANY_SOURCES.length} registered source(s): ${COMPANY_SOURCES.map(s => s.name).join(', ')}\n`);

    const perSourceCounts = new Map<string, number>();
    const allTokens: SeedToken[] = [];

    for (const source of COMPANY_SOURCES) {
        try {
            console.log(`Fetching from ${source.name}...`);
            const tokens = await source.fetch();
            perSourceCounts.set(source.name, tokens.length);
            allTokens.push(...tokens);
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error(`  ${source.name} failed, skipping: ${msg}`);
            perSourceCounts.set(source.name, 0);
        }
    }

    const { unique, duplicatesCollapsed } = dedupe(allTokens);

    for (const token of unique) {
        await upsertCompany(token);
    }

    const byProvider = new Map<string, number>();
    for (const t of unique) {
        byProvider.set(t.provider, (byProvider.get(t.provider) ?? 0) + 1);
    }

    console.log('\n=== Seed summary ===');
    console.log(`Total unique companies: ${unique.length}`);
    console.log(`Duplicate (provider, token) pairs collapsed across sources: ${duplicatesCollapsed}`);

    console.log('\nBy source (raw tokens found, before cross-source dedup):');
    for (const [name, count] of perSourceCounts) {
        console.log(`  ${name.padEnd(20)} ${count}`);
    }

    console.log('\nBy provider (final unique count):');
    for (const [ats, count] of [...byProvider.entries()].sort((a, b) => b[1] - a[1])) {
        console.log(`  ${ats.padEnd(16)} ${count}`);
    }

    const allCompanies = await db.company.findMany({ select: { ats: true, token: true, name: true } });
    await validateSample(allCompanies);
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
