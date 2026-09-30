import { describe, it, expect, afterEach, vi } from 'vitest';
import { getJwtSecret } from './jwt-secret';

const original = process.env.JWT_SECRET;

afterEach(() => {
    process.env.JWT_SECRET = original;
    vi.resetModules();
});

describe('getJwtSecret', () => {
    it('throws when JWT_SECRET is unset', () => {
        delete process.env.JWT_SECRET;
        expect(() => getJwtSecret()).toThrow(/JWT_SECRET is not set/);
    });

    it('throws when JWT_SECRET is blank', () => {
        process.env.JWT_SECRET = '   ';
        expect(() => getJwtSecret()).toThrow(/JWT_SECRET is not set/);
    });

    it('returns the encoded secret when set', () => {
        process.env.JWT_SECRET = 'abc';
        expect(Array.from(getJwtSecret())).toEqual([97, 98, 99]);
    });
});

describe('modules that sign or verify sessions', () => {
    it('lib/auth/session refuses to load without JWT_SECRET', async () => {
        delete process.env.JWT_SECRET;
        await expect(import('./session')).rejects.toThrow(/JWT_SECRET is not set/);
    });

    it('middleware refuses to load without JWT_SECRET', async () => {
        delete process.env.JWT_SECRET;
        await expect(import('../../middleware')).rejects.toThrow(/JWT_SECRET is not set/);
    });

    it('instrumentation register() throws at startup without JWT_SECRET', async () => {
        delete process.env.JWT_SECRET;
        const { register } = await import('../../instrumentation');
        await expect(register()).rejects.toThrow(/JWT_SECRET is not set/);
    });
});
