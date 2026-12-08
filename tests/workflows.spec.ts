import { Lab } from './fixtures/lab.js';
import { credentialsFor, loadWorkflows } from './fixtures/data.js';
import { runWorkflow } from './fixtures/run-workflow.js';
import { test } from './fixtures/testlab.js';
import './steps/index.js';

const workflows = await loadWorkflows();

for (const wf of workflows) {
  test(wf.name, { tag: [`@workflow:${wf.id}`, ...wf.tags.map((t) => `@${t}`)] }, async ({ browser, data }, testInfo) => {
    // Playwright's `trace: 'on'` also records contexts created here.
    const lab = new Lab(browser, data.env, credentialsFor(wf, data), data.sessionMode, {
      contextOptions: { recordVideo: { dir: testInfo.outputPath('video') } },
    });
    try {
      await runWorkflow(wf, lab);
    } finally {
      await lab.close();
      for (const v of await Promise.all(lab.videos())) if (v) await testInfo.attach('video', { path: v, contentType: 'video/webm' });
    }
  });
}
