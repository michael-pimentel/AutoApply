/**
 * Resets a user's password directly. For local recovery when you're locked out
 * and the email-based reset flow isn't an option (e.g. it's not set up yet).
 *
 * Usage: npx tsx scripts/reset-password.ts <email> <new-password>
 */
import 'dotenv/config';
import { db } from '../lib/db/db';
import { hashPassword, validatePassword } from '../lib/auth/password';

async function main() {
    const [email, password] = process.argv.slice(2);
    if (!email || !password) {
        console.error('Usage: npx tsx scripts/reset-password.ts <email> <new-password>');
        process.exit(1);
    }

    const validation = validatePassword(password);
    if (!validation.valid) {
        console.error('Password does not meet requirements:', validation.errors.join(', '));
        process.exit(1);
    }

    const user = await db.user.findUnique({ where: { email } });
    if (!user) {
        console.error(`No user found with email ${email}`);
        process.exit(1);
    }

    const passwordHash = await hashPassword(password);
    await db.user.update({ where: { id: user.id }, data: { passwordHash } });

    console.log(`Password reset for ${email}.`);
}

main()
    .catch(err => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => db.$disconnect());
