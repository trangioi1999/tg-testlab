import { expect } from '@playwright/test';
import { defineSteps } from '../fixtures/registry.js';

/** Steps for the fake BPA (server/src/testing/fake-bpa.ts): demos and self-tests without VPN. */
defineSteps('demo', {
  async openHome(page, ctx) {
    await page.goto('/home');
    await expect(page.locator('#user')).not.toHaveText('Đang tải…');
    ctx.shared['lastUser'] = await page.locator('#user').textContent();
  },
  async expectUser(page, ctx) {
    await page.goto('/home');
    await expect(page.locator('#user')).toHaveText(String(ctx.with['username']));
  },
});
