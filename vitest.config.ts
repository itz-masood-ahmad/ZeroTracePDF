import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['packages/pdf-core/tests/**/*.test.ts'],
    testTimeout: 30000,
  },
});
