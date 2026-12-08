import { defineConfig } from '@playwright/test';

/** TestLab testing itself: the built app + server in demo mode against the fake BPA. Needs `npm run build -w app` first. */
export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { trace: 'retain-on-failure', ...(process.env['PW_CHANNEL'] ? { channel: process.env['PW_CHANNEL'] } : {}) },
});
