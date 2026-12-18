import { defineConfig, devices } from '@playwright/test';
import { E2E_API_PORT, E2E_WEB_PORT, e2eEnv } from './e2e/env';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: `http://localhost:${E2E_WEB_PORT}`, locale: 'pt-BR', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], locale: 'pt-BR' } }],
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: '../api',
      url: `http://localhost:${E2E_API_PORT}/health`,
      env: e2eEnv(),
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm exec next start -p ${E2E_WEB_PORT}`,
      url: `http://localhost:${E2E_WEB_PORT}/login`,
      env: { API_URL: `http://localhost:${E2E_API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
