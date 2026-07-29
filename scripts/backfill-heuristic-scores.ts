/**
 * One-time backfill: computes heuristicScore for every currently-open job that
 * doesn't have one cached yet, in a SINGLE bulk SQL upsert rather than one
 * sequential write per job (that took 37s for 387 jobs when it was still on the
 * triage page's request path -- see Bug 3). Going forward, ingest computes this
 * itself as jobs come in; this script only exists to catch up the existing backlog.
 *
 * Usage: npx tsx scripts/backfill-heuristic-scores.ts
 */
import 'dotenv/config';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { db } from '../lib/db/db';
import { extractResumeKeywords, computeHeuristicScore } from '../lib/filter/heuristic';
import { getResumeText } from '../lib/scoring/get-resume-text';

async function main() {
    const user = await db.user.findFirst();
    if (!user) {
        console.error('No user found -- nothing to backfill against.');
        process.exit(1);
    }

    let resumeKeywords: string[] = [];
    try {
        const resumeText = await getResumeText(user.id);
        resumeKeywords = extractResumeKeywords(resumeText);
        console.log(`Extracted ${resumeKeywords.length} resume keywords.`);
    } catch (err) {
        console.warn(`No resume available (${(err as Error).message}) -- scoring on target-role-title signal only.`);
    }

    const jobs = await db.job.findMany({
        where: { closedAt: null, review: { heuristicScore: null } },
        select: { id: true, title: true, descriptionText: true },
    });

    console.log(`Found ${jobs.length} open job(s) missing a heuristicScore.`);
    if (jobs.length === 0) {
        console.log('Nothing to backfill.');
        return;
    }

    const rows = jobs.map(job => {
        const score = computeHeuristicScore(resumeKeywords, { title: job.title, descriptionText: job.descriptionText });
        return Prisma.sql`(${randomUUID()}, ${job.id}, 'NEW'::"JobReviewStatus", ${score})`;
    });

    await db.$executeRaw`
        INSERT INTO "JobReview" (id, "jobId", status, "heuristicScore")
        VALUES ${Prisma.join(rows)}
        ON CONFLICT ("jobId") DO UPDATE SET "heuristicScore" = EXCLUDED."heuristicScore"
    `;

    console.log(`Backfilled heuristicScore for ${jobs.length} job(s) in one bulk upsert.`);
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
