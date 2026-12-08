import { defineConfig } from '@playwright/test';

/** Tests of the test engine itself, against the fake BPA. No VPN needed. */
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  reporter: 'list',
  use: { trace: 'off', video: 'off' },
});
