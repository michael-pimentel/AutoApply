/**
 * Creates an Application record (status DRAFT) for the given job+user,
 * then calls AutoApplyService to submit it via Puppeteer.
 * Logs the result to the AutopilotLog table.
 *
 * Usage: npx tsx scripts/create-application.ts --jobId <id> --userId <id>
 */

// dotenv must be loaded before PrismaClient is instantiated
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('dotenv').config();

import { PrismaClient } from '@prisma/client';
import { AutoApplyService } from '../lib/auto-apply/auto-apply-service';

const db = new PrismaClient();

async function main() {
    const args = process.argv.slice(2);
    const jobIdFlag = args.indexOf('--jobId');
    const userIdFlag = args.indexOf('--userId');

    if (jobIdFlag === -1 || !args[jobIdFlag + 1] || userIdFlag === -1 || !args[userIdFlag + 1]) {
        console.error('Usage: npx tsx scripts/create-application.ts --jobId <id> --userId <id>');
        process.exit(1);
    }

    const jobId = args[jobIdFlag + 1];
    const userId = args[userIdFlag + 1];

    // Guard: don't double-apply
    const existing = await db.application.findUnique({ where: { userId_jobId: { userId, jobId } } });
    if (existing) {
        console.log(JSON.stringify({ skipped: true, reason: 'already_applied', applicationId: existing.id }));
        return;
    }

    // Create DRAFT application
    const application = await db.application.create({
        data: { userId, jobId, status: 'DRAFT' },
    });

    console.log(`[create-application] Created application ${application.id} for job ${jobId}`);

    const service = new AutoApplyService();
    try {
        await service.apply(application.id);

        await db.autopilotLog.create({
            data: {
                userId,
                action: 'SUBMIT',
                jobId,
                status: 'SUCCESS',
                metadata: JSON.stringify({ applicationId: application.id }),
            },
        });

        console.log(JSON.stringify({ success: true, applicationId: application.id, jobId }));
    } catch (err) {
        const message = (err as Error).message;

        await db.autopilotLog.create({
            data: {
                userId,
                action: 'SUBMIT',
                jobId,
                status: 'FAILED',
                errorMessage: message,
                metadata: JSON.stringify({ applicationId: application.id }),
            },
        });

        console.error(`[create-application] FAILED for job ${jobId}: ${message}`);
        console.log(JSON.stringify({ success: false, applicationId: application.id, jobId, error: message }));
        process.exit(1);
    }
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
