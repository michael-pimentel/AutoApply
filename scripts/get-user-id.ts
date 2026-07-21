require('dotenv').config();
import { PrismaClient } from '@prisma/client';
const db = new PrismaClient();
db.user.findMany({ select: { id: true, email: true } })
    .then(users => {
        console.log('\nUsers in your database:');
        users.forEach(u => console.log(`  email: ${u.email}\n  id:    ${u.id}\n`));
        if (users.length === 0) console.log('  No users found.');
    })
    .finally(() => db.$disconnect());
