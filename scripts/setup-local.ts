/**
 * One-time local setup: creates the owner account (OWNER_EMAIL), imports a resume PDF
 * as the base resume, and pre-fills the application profile from facts on that resume.
 * Safe to re-run: it never overwrites a profile field you've already filled in.
 *
 * Usage: npx tsx scripts/setup-local.ts "C:\path\to\resume.pdf"
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { db } from '../lib/db/db';
import { getOwnerEmail } from '../lib/auth/owner';
import { hashPassword } from '../lib/auth/password';
import { extractResumeText } from '../lib/llm/extract-resume-text';
import { DEFAULT_FILTER_PREFS } from '../lib/filter/defaults';

// Facts from your resume live in profile.local.json (gitignored, so your phone number and
// links never land in git). Anything not on the resume (work authorization, sponsorship,
// relocation, start date, salary) stays empty for you to fill in on the Profile page -- the
// applier stops and asks rather than guessing those.
function loadResumeFacts(): Record<string, string> {
    const file = path.join(process.cwd(), 'profile.local.json');
    if (!existsSync(file)) {
        console.log('No profile.local.json -- skipping the profile pre-fill. (Copy the field names from UserProfile.)');
        return {};
    }
    return JSON.parse(readFileSync(file, 'utf8'));
}

async function main() {
    const resumePath = process.argv[2];
    const email = getOwnerEmail();

    let user = await db.user.findUnique({ where: { email } });
    if (!user) {
        // Local mode signs you in automatically (LOCAL_AUTO_LOGIN), so the account gets a
        // random password nobody knows. Run scripts/reset-password.ts to set a real one.
        user = await db.user.create({
            data: { email, passwordHash: await hashPassword(randomBytes(32).toString('hex')) },
        });
        console.log(`Created owner account ${email}`);
    } else {
        console.log(`Owner account ${email} already exists`);
    }

    if (resumePath) {
        const buffer = readFileSync(resumePath);
        const content = buffer.toString('base64');
        const filename = path.basename(resumePath);
        const textContent = await extractResumeText(content, filename);
        await db.resume.updateMany({ where: { userId: user.id }, data: { isBase: false } });
        await db.resume.create({ data: { userId: user.id, filename, content, textContent, isBase: true } });
        console.log(`Imported ${filename} as the base resume (${textContent.length} chars of text)`);
    }

    const existing = await db.userProfile.findUnique({ where: { userId: user.id } });
    const fill: Record<string, string> = {};
    for (const [key, value] of Object.entries({ ...loadResumeFacts(), email })) {
        const current = existing?.[key as keyof typeof existing];
        if (current === null || current === undefined || current === '') fill[key] = value;
    }
    await db.userProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...fill },
        update: fill,
    });
    console.log(`Profile: filled ${Object.keys(fill).length} empty field(s) from the resume`);

    await db.userFilterPrefs.upsert({ where: { userId: user.id }, create: { userId: user.id, ...DEFAULT_FILTER_PREFS }, update: {} });
}

main()
    .catch(err => { console.error(err); process.exit(1); })
    .finally(() => db.$disconnect());
