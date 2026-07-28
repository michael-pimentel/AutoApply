/**
 * Seeds the Company table from the two SimplifyJobs README files. Regex-extracts
 * every ATS apply URL, derives (provider, token) pairs, dedupes, and upserts.
 *
 * Usage: npx tsx scripts/seed-companies.ts
 */
import 'dotenv/config';
import type { AtsProvider } from '@prisma/client';
import { db } from '../lib/db/db';
import { fetchJobs } from '../lib/ats';
import { detectAllAtsInText, humanizeToken, type DetectedCompany } from '../lib/ats/detect';
import { USER_AGENT } from '../lib/ats/http';

const SOURCES = [
    'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/README.md',
    'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/README.md',
];

const VALIDATION_SAMPLE_SIZE = 10;
const VALIDATION_CONCURRENCY = 3;

async function fetchReadme(url: string): Promise<string> {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
    return res.text();
}

function dedupe(companies: DetectedCompany[]): DetectedCompany[] {
    const seen = new Map<string, DetectedCompany>();
    for (const c of companies) {
        seen.set(`${c.ats}:${c.token}`, c);
    }
    return [...seen.values()];
}

async function upsertCompany(company: DetectedCompany): Promise<void> {
    await db.company.upsert({
        where: { ats_token: { ats: company.ats, token: company.token } },
        create: {
            name: humanizeToken(company.token),
            ats: company.ats,
            token: company.token,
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
    console.log('Fetching SimplifyJobs READMEs...');
    const texts = await Promise.all(SOURCES.map(fetchReadme));

    const found = dedupe(texts.flatMap(detectAllAtsInText));
    console.log(`\nFound ${found.length} unique (provider, token) pairs across both READMEs.`);

    for (const company of found) {
        await upsertCompany(company);
    }

    const byProvider = new Map<string, number>();
    for (const c of found) {
        byProvider.set(c.ats, (byProvider.get(c.ats) ?? 0) + 1);
    }

    console.log('\n=== Seed summary ===');
    console.log(`Total unique companies: ${found.length}`);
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
