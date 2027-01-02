import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname) },
  },
  test: {
    include: ['lib/**/*.test.ts', 'electron/**/*.test.ts', 'components/**/*.test.{ts,tsx}', 'app/**/*.test.ts', 'middleware.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
