import { defineConfig } from '@playwright/test';

const runDir = process.env['TESTLAB_RUN_DIR'] ?? '../.testlab/runs/local';

/** Workflows (workflows.spec.ts) and API smoke tests (api/*.spec.ts) against TESTLAB_ENV. */
export default defineConfig({
  testDir: '.',
  testMatch: ['workflows.spec.ts', 'api/**/*.spec.ts'],
  outputDir: `${runDir}/artifacts`,
  timeout: 5 * 60_000,
  workers: Number(process.env['TESTLAB_WORKERS'] ?? 2),
  reporter: [
    ['json', { outputFile: `${runDir}/report.json` }],
    ['junit', { outputFile: `${runDir}/junit.xml` }],
    ['html', { outputFolder: `${runDir}/html`, open: 'never' }],
    ...(process.env['TESTLAB_IPC'] ? [['./reporters/testlab-reporter.ts'] as [string]] : [['list'] as [string]]),
  ],
  use: {
    trace: 'on',
    screenshot: 'only-on-failure',
    ...(process.env['PW_CHANNEL'] ? { channel: process.env['PW_CHANNEL'] } : {}),
    headless: process.env['TESTLAB_HEADED'] !== '1',
  },
});
