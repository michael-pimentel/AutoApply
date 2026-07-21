require('dotenv').config();
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
const userId = process.env.AUTOAPPLY_USER_ID;
if (!userId) {
  console.error('AUTOAPPLY_USER_ID not set');
  process.exit(1);
}
const today = new Date();
today.setHours(0,0,0,0);
const tomorrow = new Date(today);
tomorrow.setDate(tomorrow.getDate()+1);
db.user.findUnique({ where: { id: userId }, select: { dailySubmissionLimit: true } })
  .then(user => {
    if (!user) {
      console.error('User not found');
      process.exit(1);
    }
    return db.autopilotLog.count({
      where: {
        userId: userId,
        status: 'SUBMITTED',
        timestamp: {
          gte: today,
          lt: tomorrow
        }
      }
    }).then(count => ({ limit: user.dailySubmissionLimit, count }));
  })
  .then(({ limit, count }) => {
    console.log(JSON.stringify({ limit, count, remaining: limit - count }));
  })
  .catch(err => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());