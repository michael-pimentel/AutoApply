/**
 * Batch apply script — runs directly without OpenClaw AI agent.
 * Applies to all unapplied Greenhouse/Lever/Ashby jobs for the configured user.
 *
 * Usage: npx tsx scripts/batch-apply.ts [--limit 50] [--concurrency 3]
 */

require('dotenv').config();

import { PrismaClient } from '@prisma/client';
import { AutoApplyService } from '../lib/auto-apply/auto-apply-service';
import { execSync } from 'child_process';

const db = new PrismaClient();

const SUPPORTED = ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'ashby.io'];

function isSupportedUrl(url: string) {
    return SUPPORTED.some(s => url.includes(s));
}

async function main() {
    const args = process.argv.slice(2);
    const limitFlag = args.indexOf('--limit');
    const concFlag = args.indexOf('--concurrency');
    const reviewMode = args.includes('--review');
    const limit = limitFlag !== -1 ? parseInt(args[limitFlag + 1], 10) : 50;
    // Review mode must be sequential — one browser open at a time
    let concurrency = concFlag !== -1 ? parseInt(args[concFlag + 1], 10) : 3;
    if (reviewMode) concurrency = 1;

    const userId = process.env.AUTOAPPLY_USER_ID;
    if (!userId) { console.error('AUTOAPPLY_USER_ID not set in .env'); process.exit(1); }

    // Skip SUBMITTED and DRAFT — retry FAILED ones
    const skip = await db.application.findMany({
        where: { userId, status: { in: ['SUBMITTED', 'DRAFT'] } },
        select: { jobId: true }
    });
    const appliedIds = new Set(skip.map(a => a.jobId));

    const blacklist = await db.companyBlacklist.findMany({ where: { userId }, select: { companyName: true } });
    const blacklistedNames = new Set(blacklist.map(b => b.companyName.toLowerCase()));

    const jobs = await db.job.findMany({
        where: { isActive: true, id: { notIn: [...appliedIds] } },
        select: { id: true, title: true, company: true, applyUrl: true },
        orderBy: { dateFound: 'desc' },
        take: limit * 5, // fetch extra to account for unsupported boards
    });

    const eligible = jobs.filter(j =>
        isSupportedUrl(j.applyUrl) && !blacklistedNames.has(j.company.toLowerCase())
    ).slice(0, limit);

    let applied_count = 0, failed_count = 0, skipped_count = 0;
    const total = eligible.length;

    function progress() {
        const done = applied_count + failed_count + skipped_count;
        const bar = '█'.repeat(Math.floor(done / total * 20)).padEnd(20, '░');
        process.stdout.write(`\r[${bar}] ${done}/${total}  ✓${applied_count} FAIL${failed_count} SKIP${skipped_count}  `);
    }

    if (reviewMode) {
        console.log('\n┌─────────────────────────────────────────────────────────┐');
        console.log('│  REVIEW MODE — Puppeteer fills forms, YOU click Submit  │');
        console.log('│  Each job opens in Chrome. Type skip+Enter to skip it.  │');
        console.log('└─────────────────────────────────────────────────────────┘');
    }
    console.log(`\nBatch apply starting: ${total} jobs | concurrency=${concurrency}${reviewMode ? ' (review)' : ''}`);
    console.log('─'.repeat(60));

    // Process in batches of `concurrency`
    for (let i = 0; i < eligible.length; i += concurrency) {
        const batch = eligible.slice(i, i + concurrency);
        await Promise.all(batch.map(async (job) => {
            const label = `${job.company} — ${job.title.slice(0, 45)}`;
            try {
                // Reuse existing FAILED record or create new
                const existing = await db.application.findUnique({
                    where: { userId_jobId: { userId, jobId: job.id } }
                });
                const application = existing
                    ? await db.application.update({ where: { id: existing.id }, data: { status: 'DRAFT', errorMessage: null } })
                    : await db.application.create({ data: { userId, jobId: job.id, status: 'DRAFT' } });

                const service = new AutoApplyService({ manualReview: reviewMode });
                await service.apply(application.id);

                await db.autopilotLog.create({
                    data: { userId, action: 'SUBMIT', jobId: job.id, status: 'SUCCESS', metadata: `batch-apply` }
                });

                applied_count++;
                process.stdout.write(`\n  ✓  ${label}\n`);
                progress();
            } catch (err: any) {
                if (err.message === 'USER_SKIPPED') {
                    // User typed 'skip' — reset to DRAFT so it shows up next time
                    await db.application.updateMany({
                        where: { userId, jobId: job.id },
                        data: { status: 'DRAFT', errorMessage: null }
                    }).catch(() => {});
                    skipped_count++;
                    process.stdout.write(`\n  ⏭  ${label} (skipped)\n`);
                } else {
                    await db.autopilotLog.create({
                        data: { userId, action: 'SUBMIT', jobId: job.id, status: 'FAILED', errorMessage: err.message?.slice(0, 255), metadata: 'batch-apply' }
                    }).catch(() => {});
                    failed_count++;
                    process.stdout.write(`\n  ✗  ${label}\n     └─ ${err.message?.slice(0, 70)}\n`);
                }
                progress();
            }
        }));
    }

    console.log(`\n\n${'─'.repeat(60)}`);
    console.log(`Done: ${applied_count} submitted | ${failed_count} failed | ${skipped_count} skipped`);
}

main()
    .catch(err => { console.error(err); process.exit(1); })
    .finally(() => db.$disconnect());
