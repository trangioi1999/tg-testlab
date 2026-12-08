import { test } from '@playwright/test';
import type { Workflow } from '@tg/shared';
import type { Lab } from './lab.js';
import { getStep } from './registry.js';

/**
 * Run every step of a workflow as its actor (spec §8.3). Each switch and each step is a test.step,
 * so they show up in the report, the trace and the TestLab run tree.
 */
export async function runWorkflow(wf: Workflow, lab: Lab): Promise<void> {
  for (const step of wf.steps) getStep(step.run); // fail fast before opening a browser
  let actor: string | undefined;
  for (const step of wf.steps) {
    const fn = getStep(step.run);
    let page = lab.page;
    if (step.actor !== actor) {
      const a = wf.actors[step.actor]!;
      page = await test.step(`→ ${step.actor}${a.context ? ` (${a.context})` : ''}`, async () => lab.switchTo(step.actor));
      actor = step.actor;
    }
    lab.ctx.with = { ...(step.with ?? {}) };
    await test.step(step.name, async () => {
      await fn(page!, lab.ctx);
    });
  }
}
