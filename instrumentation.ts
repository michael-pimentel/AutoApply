import { getJwtSecret } from './lib/auth/jwt-secret';

// Runs once when the Next.js server boots. Checking required secrets here makes a
// misconfigured deploy fail at startup instead of on its first request.
export async function register() {
    getJwtSecret();
}
