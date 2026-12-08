#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { StartRunRequest } from '@tg/shared';
import { buildRuntime } from './deps.js';
import { failuresOf, runComment } from './tickets/analyze.js';

const USAGE = `Cách dùng:
  testlab run api --env <env> [--service <service>]... [--jira <KEY>]
  testlab run workflow --env <env> --workflow <id>... [--jira <KEY>]

Kết quả JUnit: .testlab/runs/<RUN-id>/junit.xml. Mã thoát 1 khi có test lỗi.`;

/** Returns the process exit code. */
export async function main(argv: string[], rootDir = resolve(process.env['TESTLAB_ROOT'] ?? process.cwd())): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: { env: { type: 'string' }, service: { type: 'string', multiple: true }, workflow: { type: 'string', multiple: true }, jira: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  const [cmd, kind] = positionals;
  if (values.help || cmd !== 'run' || (kind !== 'api' && kind !== 'workflow') || !values.env) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }
  if (kind === 'workflow' && !values.workflow?.length) { console.error('Cần ít nhất một --workflow'); return 2; }

  const { deps, queue, runStore, who } = await buildRuntime(rootDir);
  const req: StartRunRequest = {
    kind, env: values.env,
    ...(values.service?.length ? { services: values.service } : {}),
    ...(values.workflow?.length ? { workflowIds: values.workflow } : {}),
    ...(values.jira ? { ticket: values.jira } : {}),
  };
  const summary = queue.enqueue(req, await who(), values.jira ? `${values.jira} (${kind})` : undefined);
  console.log(`${summary.id}: đang chạy ${kind} trên ${values.env}…`);
  for await (const e of queue.events(summary.id)) {
    if (e.type === 'node' && (e.node.kind === 'workflow' || e.node.kind === 'api') && e.node.status !== 'running') {
      console.log(`  ${e.node.status === 'passed' ? 'ĐẠT ' : e.node.status === 'skipped' ? 'BỎ QUA' : 'LỖI '}  ${e.node.label}${e.node.error ? `: ${e.node.error.message.split('\n')[0]}` : ''}`);
    }
  }
  const detail = await runStore.get(summary.id);
  const s = detail.summary;
  console.log(`${s.id}: ${s.status}, ${s.counts.passed} đạt, ${s.counts.failed} lỗi, ${s.counts.skipped} bỏ qua. JUnit: .testlab/runs/${s.id}/junit.xml`);
  if (values.jira) {
    const jira = deps.jira ? await deps.jira() : null;
    if (!jira) console.error('Không comment Jira: chưa có JIRA_TOKEN.');
    else {
      await jira.addComment(values.jira, runComment(s, failuresOf(detail.tree))).then(() => console.log(`Đã comment kết quả vào ${values.jira}.`), (e: Error) => console.error(`Comment Jira lỗi: ${e.message}`));
    }
  }
  return s.status === 'passed' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e: Error) => { console.error(e.message); process.exit(1); });
}
