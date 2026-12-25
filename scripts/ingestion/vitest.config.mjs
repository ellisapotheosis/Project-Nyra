import { defineConfig } from 'vitest/config';

// This standalone npm package must not load the root workspace configuration.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['__tests__/**/*.test.ts'],
  },
});
