/**
 * Manual apply script — opens each job in your real Chrome browser one at a time.
 * No Puppeteer, no bot detection. You fill the form, press Enter to mark done, or 's' to skip.
 *
 * Usage: npx tsx scripts/open-apply.ts [--limit 20]
 */

require('dotenv').config();

import { PrismaClient } from '@prisma/client';
import { exec } from 'child_process';
import * as readline from 'readline';

const db = new PrismaClient();

const SUPPORTED = ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'ashby.io'];

function openInChrome(url: string) {
    // Opens in default browser on Windows
    exec(`start "" "${url}"`);
}

function ask(prompt: string): Promise<string> {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise(resolve => rl.question(prompt, ans => { rl.close(); resolve(ans.trim().toLowerCase()); }));
}

async function main() {
    const args = process.argv.slice(2);
    const limitIdx = args.indexOf('--limit');
    const limit = limitIdx !== -1 ? parseInt(args[limitIdx + 1], 10) : 20;

    const userId = process.env.AUTOAPPLY_USER_ID!;

    const done = await db.application.findMany({
        where: { userId, status: 'SUBMITTED' },
        select: { jobId: true },
    });
    const doneIds = new Set(done.map(a => a.jobId));

    const jobs = await db.job.findMany({
        where: { isActive: true, id: { notIn: [...doneIds] } },
        select: { id: true, title: true, company: true, applyUrl: true },
        orderBy: { dateFound: 'desc' },
        take: limit * 4,
    });

    const eligible = jobs.filter(j => SUPPORTED.some(s => j.applyUrl.includes(s))).slice(0, limit);

    if (!eligible.length) {
        console.log('No unapplied jobs found.');
        return;
    }

    console.log(`\n${'─'.repeat(60)}`);
    console.log(` ${eligible.length} jobs to apply to`);
    console.log(` Enter = submitted  |  s = skip  |  q = quit`);
    console.log(`${'─'.repeat(60)}\n`);

    let submitted = 0, skipped = 0;

    for (let i = 0; i < eligible.length; i++) {
        const job = eligible[i];
        console.log(`[${i + 1}/${eligible.length}] ${job.company} — ${job.title}`);
        console.log(`  ${job.applyUrl}`);

        openInChrome(job.applyUrl);

        const ans = await ask(`  Fill out the form in Chrome, then press Enter (or 's' skip, 'q' quit): `);

        if (ans === 'q') {
            console.log('Quitting.');
            break;
        }

        if (ans === 's') {
            console.log('  Skipped.\n');
            skipped++;
            continue;
        }

        // Mark submitted
        const existing = await db.application.findUnique({
            where: { userId_jobId: { userId, jobId: job.id } },
        });
        if (existing) {
            await db.application.update({ where: { id: existing.id }, data: { status: 'SUBMITTED', submittedAt: new Date(), errorMessage: null } });
        } else {
            await db.application.create({ data: { userId, jobId: job.id, status: 'SUBMITTED', submittedAt: new Date() } });
        }

        console.log(`  ✓ Marked submitted.\n`);
        submitted++;
    }

    console.log(`${'─'.repeat(60)}`);
    console.log(` Done — ${submitted} submitted, ${skipped} skipped`);
}

main().catch(console.error).finally(() => db.$disconnect());
