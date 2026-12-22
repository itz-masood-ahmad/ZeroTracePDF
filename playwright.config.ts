import { defineConfig } from '@playwright/test';

const basePath = process.env.VITE_BASE_PATH || '/zerotracepdf-ci-check/';
const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
const externalUrl = process.env.ZEROTRACEPDF_E2E_URL;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: externalUrl || `http://127.0.0.1:4173${normalizedBase}`,
    trace: 'on-first-retry',
    ...(process.env.CI ? {} : { channel: 'chrome' }),
  },
  ...(externalUrl
    ? {}
    : {
        webServer: {
          command: 'node scripts/ci/serve-subpath-dist.mjs',
          url: `http://127.0.0.1:4173${normalizedBase}`,
          reuseExistingServer: !process.env.CI,
          timeout: 30000,
          env: {
            VITE_BASE_PATH: normalizedBase,
            PORT: '4173',
          },
        },
      }),
});
