import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'url';

// Unit tests for plain TypeScript (utils, api helpers, stores). Vue components are covered by the build.
export default defineConfig({
  resolve: {
    alias: { src: fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
