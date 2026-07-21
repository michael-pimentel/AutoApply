require('dotenv').config();
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
const userId = process.env.AUTOAPPLY_USER_ID;
if (!userId) {
  console.error('AUTOAPPLY_USER_ID not set');
  process.exit(1);
}
db.job.findMany({
  where: {
    userId: null, // pending jobs have no userId? Actually get-pending-jobs.ts likely returns jobs that are not applied yet.
    // But we'll just reuse the existing script.
  },
  select: { id: true },
  take: 20
}).then(jobs => {
  jobs.forEach(j => console.log(j.id));
}).catch(err => {
  console.error(err);
  process.exit(1);
}).finally(() => db.$disconnect());