import { defineConfig } from '@playwright/test';

export default defineConfig({
  timeout: 60_000,
  workers: 3,
  fullyParallel: true,
  reporter: [['list']],
  projects: [
    { name: 'e2e', testDir: 'tests/e2e' },
    { name: 'live', testDir: 'tests/live', timeout: 120_000 },
  ],
});
