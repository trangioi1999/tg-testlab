import type { Page, Response } from '@playwright/test';

/** What a step function gets besides the page. */
export interface StepCtx {
  /** Values passed between steps of one run (e.g. shared.orderId). */
  shared: Record<string, unknown>;
  /** The step's `with` from the workflow YAML. */
  with: Record<string, unknown>;
  /** Wait for an API response, e.g. 'POST /payment-orders/{id}/cancel-request' (path relative to apiBaseUrl). */
  waitForApi(spec: string, timeoutMs?: number): Promise<Response>;
}

export type StepFn = (page: Page, ctx: StepCtx) => Promise<void>;

const registry = new Map<string, StepFn>();

/** Register step functions under `<area>.<name>`, the value of `run:` in workflow YAML. */
export function defineSteps(area: string, steps: Record<string, StepFn>): void {
  for (const [name, fn] of Object.entries(steps)) registry.set(`${area}.${name}`, fn);
}

export function getStep(run: string): StepFn {
  const fn = registry.get(run);
  if (!fn) throw new Error(`Step ${run} is not registered. Add it in tests/steps/${run.split('.')[0]}.ts`);
  return fn;
}
