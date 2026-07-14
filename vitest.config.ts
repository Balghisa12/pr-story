import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./ui-src/test-setup.ts'],
    include: ['ui-src/**/*.test.{ts,tsx}', 'schema/**/*.test.ts', 'scripts/**/*.test.mjs'],
  },
});
