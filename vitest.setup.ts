import '@testing-library/jest-dom/vitest';

// lib/auth/jwt-secret.ts refuses to load without a secret (by design); give tests one.
process.env.JWT_SECRET ??= 'test-only-jwt-secret-not-used-anywhere-real';
