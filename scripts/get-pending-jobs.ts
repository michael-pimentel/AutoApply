/**
 * Queries the DB for jobs that have no application for the given user,
 * are not blacklisted, and are active. Outputs JSON to stdout.
 *
 * Usage: npx tsx scripts/get-pending-jobs.ts --userId <id> [--limit 20]
 */

// dotenv must be loaded before PrismaClient is instantiated
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('dotenv').config();

import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();

async function main() {
    const args = process.argv.slice(2);
    const userIdFlag = args.indexOf('--userId');
    const limitFlag = args.indexOf('--limit');
    const daysFlag = args.indexOf('--days');

    if (userIdFlag === -1 || !args[userIdFlag + 1]) {
        console.error('Usage: npx tsx scripts/get-pending-jobs.ts --userId <id> [--limit 20] [--days 7]');
        process.exit(1);
    }

    const userId = args[userIdFlag + 1];
    const limit = limitFlag !== -1 ? parseInt(args[limitFlag + 1], 10) : 20;
    const days = daysFlag !== -1 ? parseInt(args[daysFlag + 1], 10) : null;
    const cutoff = days ? new Date(Date.now() - days * 24 * 60 * 60 * 1000) : null;

    // Jobs already applied to by this user
    const existingApps = await db.application.findMany({
        where: { userId },
        select: { jobId: true },
    });
    const appliedJobIds = existingApps.map(a => a.jobId);

    // Companies blacklisted by this user
    const blacklist = await db.companyBlacklist.findMany({
        where: { userId },
        select: { companyName: true },
    });
    const blacklistedNames = blacklist.map(b => b.companyName.toLowerCase());

    const jobs = await db.job.findMany({
        where: {
            isActive: true,
            id: { notIn: appliedJobIds },
            ...(cutoff ? { dateFound: { gte: cutoff } } : {}),
        },
        select: { id: true, title: true, company: true, applyUrl: true, source: true },
        take: limit,
        orderBy: { dateFound: 'desc' },
    });

    const filtered = jobs.filter(
        j => !blacklistedNames.includes(j.company.toLowerCase())
    );

    console.log(JSON.stringify(filtered));
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
