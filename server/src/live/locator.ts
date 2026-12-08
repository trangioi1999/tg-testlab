/** What the injected recorder reports about the element a user acted on. */
export interface ElementInfo {
  tag: string;
  css: string;
  testId?: string;
  role?: string;
  name?: string;
  label?: string;
  placeholder?: string;
  formControlName?: string;
  text?: string;
}

const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Locator by the spec's priority: data-testid → role+name → label → placeholder → formcontrolname → text → CSS (fragile). */
export function generateLocator(el: ElementInfo): { code: string; fragile: boolean } {
  if (el.testId) return { code: `getByTestId(${q(el.testId)})`, fragile: false };
  if (el.role && el.name) return { code: `getByRole(${q(el.role)}, { name: ${q(el.name)} })`, fragile: false };
  if (el.label) return { code: `getByLabel(${q(el.label)})`, fragile: false };
  if (el.placeholder) return { code: `getByPlaceholder(${q(el.placeholder)})`, fragile: false };
  if (el.formControlName) return { code: `locator('[formcontrolname="${el.formControlName.replace(/"/g, '')}"]')`, fragile: false };
  if (el.text && el.text.length <= 40) return { code: `getByText(${q(el.text)}, { exact: true })`, fragile: false };
  return { code: `locator(${q(el.css)})`, fragile: true };
}

export interface RecordedAction { act: 'goto' | 'click' | 'fill' | 'select' | 'check' | 'uncheck' | 'press' | 'expect'; locator: string; value?: string }

export function actionToCode(a: RecordedAction): string {
  if (a.act === 'goto') return `await page.${a.locator};`;
  const v = a.value !== undefined ? q(a.value) : '';
  switch (a.act) {
    case 'click': return `await page.${a.locator}.click();`;
    case 'fill': return `await page.${a.locator}.fill(${v});`;
    case 'select': return `await page.${a.locator}.selectOption(${v});`;
    case 'check': return `await page.${a.locator}.check();`;
    case 'uncheck': return `await page.${a.locator}.uncheck();`;
    case 'press': return `await page.${a.locator}.press(${v});`;
    case 'expect': return `await expect(page.${a.locator}).toBeVisible();`;
  }
}

/** A draft step file (spec §8.1): not registered anywhere until a reviewer approves the AI cleanup. */
export function draftFile(opts: { workflowId: string; stepId: string; run: string; username: string; recordedAt: string; actions: RecordedAction[] }): string {
  const [area, fn] = opts.run.split('.') as [string, string];
  return [
    `// Bản nháp ghi lại ${opts.recordedAt} cho workflow ${opts.workflowId}, bước ${opts.stepId}, user ${opts.username}. Chưa duyệt.`,
    `import { expect } from '@playwright/test';`,
    `import { defineSteps } from '../../fixtures/registry.js';`,
    '',
    `defineSteps(${q(area)}, {`,
    `  async ${fn}(page, ctx) {`,
    ...opts.actions.map((a) => `    ${actionToCode(a)}`),
    `    void ctx; void expect;`,
    `  },`,
    `});`,
    '',
  ].join('\n');
}
