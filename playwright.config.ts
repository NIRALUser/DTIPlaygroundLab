import { defineConfig, devices } from '@playwright/test';

// Browser smoke tests of the built SPA (tests/e2e/*.spec.ts).
//
// Mocked mode (default, CI): dist/spa is served by tests/e2e/serve.mjs and every /api/v1 request is answered by
// tests/e2e/support/mockApi.ts from the fixture files under tests/ (build first: npx quasar build).
//   npm run test:e2e
// Live mode: against a separate DTIPlayground test server that serves this build and can read this checkout.
// Use a spare port, never the port of the production server (6543), and stop it by its own pid afterwards:
//   dmriplayground serve --host 127.0.0.1 -p 6599 -d $PWD/dist/spa & E2E_PID=$!
//   E2E_BASE_URL=http://127.0.0.1:6599 npm run test:e2e; kill $E2E_PID
const live = process.env.E2E_BASE_URL;
const port = Number(process.env.E2E_PORT || 4173);

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: live || `http://127.0.0.1:${port}`,
    viewport: { width: 1400, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } } }],
  webServer: live ? undefined : {
    command: `node tests/e2e/serve.mjs ${port} dist/spa`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
