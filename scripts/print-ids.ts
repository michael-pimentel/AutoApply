require('dotenv').config();
import { PrismaClient } from '@prisma/client';
const { execSync } = require('child_process');
const userId = process.env.AUTOAPPLY_USER_ID;
if (!userId) {
  console.error('AUTOAPPLY_USER_ID not set');
  process.exit(1);
}
// Use the existing get-pending-jobs.ts script
const result = execSync(`npx tsx scripts/get-pending-jobs.ts --userId ${userId} --limit 20`, { encoding: 'utf8' });
const jobs = JSON.parse(result);
jobs.forEach(job => {
  console.log(job.id);
});