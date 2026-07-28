/**
 * Adds a single company by its careers URL: auto-detects the ATS, verifies the
 * feed actually returns jobs, and only then inserts it into the Company table.
 *
 * Usage: npx tsx scripts/add-company.ts <careers-url>
 * Example: npx tsx scripts/add-company.ts https://jobs.ashbyhq.com/ramp
 */
import 'dotenv/config';
import { db } from '../lib/db/db';
import { fetchJobs } from '../lib/ats';
import { detectAtsFromUrl, humanizeToken } from '../lib/ats/detect';

async function main() {
    const url = process.argv[2];
    if (!url) {
        console.error('Usage: npx tsx scripts/add-company.ts <careers-url>');
        process.exit(1);
    }

    const detected = detectAtsFromUrl(url);
    if (!detected) {
        console.error(`Could not detect an ATS from that URL: ${url}`);
        console.error('Recognized hosts: (job-)boards.greenhouse.io, jobs.lever.co, jobs.ashbyhq.com, jobs.smartrecruiters.com, *.recruitee.com');
        process.exit(1);
    }

    console.log(`Detected ${detected.ats} board token "${detected.token}" -- verifying the feed...`);

    let jobCount: number;
    try {
        const jobs = await fetchJobs(detected);
        jobCount = jobs.length;
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`Feed check failed: ${msg}`);
        process.exit(1);
    }

    if (jobCount === 0) {
        console.error(`Feed returned zero jobs for ${detected.ats} token "${detected.token}" -- not inserting.`);
        console.error('This could mean the token is wrong, or the company genuinely has no open roles right now.');
        process.exit(1);
    }

    const name = humanizeToken(detected.token);
    const company = await db.company.upsert({
        where: { ats_token: { ats: detected.ats, token: detected.token } },
        create: { name, ats: detected.ats, token: detected.token, active: true, failCount: 0 },
        update: {},
    });

    console.log(`\nAdded: ${company.name} (${company.ats}, token "${company.token}") -- ${jobCount} jobs found.`);
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
