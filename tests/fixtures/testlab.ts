import { test as base } from '@playwright/test';
import { loadRunData, type RunData } from './data.js';

/** `data`: environment, roles, users and secrets for this run, loaded once per worker. */
export const test = base.extend<object, { data: RunData }>({
  data: [async ({}, use) => { await use(await loadRunData()); }, { scope: 'worker' }],
});

export { expect } from '@playwright/test';
