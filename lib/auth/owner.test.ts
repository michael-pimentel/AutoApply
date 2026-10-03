import { describe, it, expect, vi } from 'vitest';
import { getOwnerEmail, getOwnerUser, isSignupEnabled, type OwnerDb } from './owner';

const env = (vars: Record<string, string> = {}) => ({ NODE_ENV: 'test', ...vars }) as NodeJS.ProcessEnv;

function fakeDb(users: Array<{ id: string; email: string }>): OwnerDb {
    return {
        user: {
            findUnique: vi.fn(async ({ where }) => users.find(u => u.email === where.email) ?? null),
        },
    };
}

describe('getOwnerEmail', () => {
    it('returns the trimmed OWNER_EMAIL', () => {
        expect(getOwnerEmail(env({ OWNER_EMAIL: '  me@example.com ' }))).toBe('me@example.com');
    });

    it('throws when OWNER_EMAIL is missing or blank', () => {
        expect(() => getOwnerEmail(env())).toThrow(/OWNER_EMAIL is not set/);
        expect(() => getOwnerEmail(env({ OWNER_EMAIL: '   ' }))).toThrow(/OWNER_EMAIL is not set/);
    });
});

describe('getOwnerUser', () => {
    const ownerEnv = env({ OWNER_EMAIL: 'owner@example.com' });

    it('returns the account whose email is OWNER_EMAIL, not just the first user', async () => {
        const db = fakeDb([
            { id: 'someone-else', email: 'other@example.com' },
            { id: 'owner', email: 'owner@example.com' },
        ]);
        await expect(getOwnerUser(db, ownerEnv)).resolves.toEqual({ id: 'owner', email: 'owner@example.com' });
    });

    it('throws when no account matches', async () => {
        await expect(getOwnerUser(fakeDb([{ id: 'x', email: 'other@example.com' }]), ownerEnv))
            .rejects.toThrow(/no account has that email/);
    });

    it('throws before querying when OWNER_EMAIL is unset', async () => {
        const db = fakeDb([{ id: 'x', email: 'other@example.com' }]);
        await expect(getOwnerUser(db, env())).rejects.toThrow(/OWNER_EMAIL is not set/);
        expect(db.user.findUnique).not.toHaveBeenCalled();
    });
});

describe('isSignupEnabled', () => {
    it('is off unless SIGNUP_ENABLED is exactly "true"', () => {
        expect(isSignupEnabled(env())).toBe(false);
        expect(isSignupEnabled(env({ SIGNUP_ENABLED: '1' }))).toBe(false);
        expect(isSignupEnabled(env({ SIGNUP_ENABLED: 'false' }))).toBe(false);
        expect(isSignupEnabled(env({ SIGNUP_ENABLED: 'true' }))).toBe(true);
    });
});
