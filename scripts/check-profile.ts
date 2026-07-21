require('dotenv').config();
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
db.userProfile.findFirst({ where: { userId: process.env.AUTOAPPLY_USER_ID! } }).then(p => {
    console.log(JSON.stringify(p, null, 2));
}).finally(() => db.$disconnect());
