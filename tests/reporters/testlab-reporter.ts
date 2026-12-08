import { relative } from 'node:path';
import type { FullResult, Reporter, TestCase, TestError, TestResult, TestStep } from '@playwright/test/reporter';
import type { NodeStatus, RunEvent, RunNode } from '@tg/shared';

type Msg = RunEvent | { type: 'run-end'; status: FullResult['status'] };

const send = (m: Msg) => { if (process.send) process.send(m); };
const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');

/**
 * Streams the run tree to the TestLab server over IPC (spec §10): one node per test,
 * one child per top-level test.step ("→ user" steps are switches). The whole test node is re-sent on each change.
 */
export default class TestlabReporter implements Reporter {
  private nodes = new Map<string, RunNode>();
  private runDir = process.env['TESTLAB_RUN_DIR'] ?? process.cwd();

  printsToStdio(): boolean {
    return false;
  }

  onTestBegin(test: TestCase): void {
    const node: RunNode = {
      id: test.id, label: test.title, kind: test.location.file.includes('/api/') ? 'api' : 'workflow',
      status: 'running', durationMs: 0, artifacts: {}, children: [],
    };
    this.nodes.set(test.id, node);
    send({ type: 'node', node });
  }

  onStepBegin(test: TestCase, _r: TestResult, step: TestStep): void {
    if (step.category !== 'test.step' || step.parent) return;
    const node = this.nodes.get(test.id);
    if (!node) return;
    node.children.push({
      id: `${test.id}/${node.children.length}`, label: step.title, kind: step.title.startsWith('→ ') ? 'switch' : 'step',
      status: 'running', durationMs: 0, artifacts: {}, children: [],
    });
    send({ type: 'node', node });
  }

  onStepEnd(test: TestCase, _r: TestResult, step: TestStep): void {
    if (step.category !== 'test.step' || step.parent) return;
    const node = this.nodes.get(test.id);
    const child = node?.children.findLast((c) => c.label === step.title && c.status === 'running');
    if (!node || !child) return;
    child.status = step.error ? 'failed' : 'passed';
    child.durationMs = step.duration;
    if (step.error) child.error = { message: firstLine(step.error) };
    send({ type: 'node', node });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const node = this.nodes.get(test.id);
    if (!node) return;
    node.status = mapStatus(result.status);
    node.durationMs = result.duration;
    if (result.error) node.error = { message: firstLine(result.error) };
    for (const a of result.attachments) {
      if (!a.path) continue;
      const rel = relative(this.runDir, a.path);
      if (a.name === 'video' && !node.artifacts.video) node.artifacts.video = rel;
      else if (a.name === 'trace') node.artifacts.trace = rel;
      else if (a.name === 'screenshot') {
        const failed = node.children.findLast((c) => c.status === 'failed');
        if (failed) failed.artifacts.screenshot = rel;
        else node.artifacts.screenshot = rel;
      }
    }
    for (const c of node.children) if (c.status === 'running') c.status = node.status === 'passed' ? 'passed' : 'failed';
    send({ type: 'node', node });
  }

  onError(error: TestError): void {
    send({ type: 'log', line: firstLine(error) });
  }

  onEnd(result: FullResult): void {
    send({ type: 'run-end', status: result.status });
  }
}

function mapStatus(s: TestResult['status']): NodeStatus {
  return s === 'passed' ? 'passed' : s === 'skipped' ? 'skipped' : 'failed';
}

function firstLine(e: TestError): string {
  return stripAnsi(e.message ?? e.value ?? 'Lỗi không rõ').split('\n').slice(0, 6).join('\n').trim();
}
