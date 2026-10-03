import { db as defaultDb } from '../db/db';

// This is a single-user app. Background work that has no session -- the ingest cron,
// CLI scripts -- acts on behalf of the one account named by OWNER_EMAIL, never on
// "whichever user row happens to come back first".

/** OWNER_EMAIL, trimmed. Throws if unset, so a misconfigured deploy fails instead of guessing. */
export function getOwnerEmail(env: NodeJS.ProcessEnv = process.env): string {
    const email = env.OWNER_EMAIL?.trim();
    if (!email) {
        throw new Error('OWNER_EMAIL is not set. Set it to the email of the account that owns this AutoApply instance.');
    }
    return email;
}

export interface OwnerDb {
    user: {
        findUnique(args: { where: { email: string }; select: { id: true; email: true } }):
            Promise<{ id: string; email: string } | null>;
    };
}

/** The owner's user row. Throws if OWNER_EMAIL is unset or matches no account. */
export async function getOwnerUser(
    db: OwnerDb = defaultDb as unknown as OwnerDb,
    env: NodeJS.ProcessEnv = process.env
): Promise<{ id: string; email: string }> {
    const email = getOwnerEmail(env);
    const user = await db.user.findUnique({ where: { email }, select: { id: true, email: true } });
    if (!user) {
        throw new Error(`OWNER_EMAIL is "${email}", but no account has that email.`);
    }
    return user;
}

/** Public sign-up is off unless SIGNUP_ENABLED is exactly "true" -- e.g. to create the owner account once. */
export function isSignupEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.SIGNUP_ENABLED === 'true';
}
