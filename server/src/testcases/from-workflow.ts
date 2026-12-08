import type { TestCase, Workflow } from '@tg/shared';

const ROLE_VI: Record<string, string> = { maker: 'Maker', checker: 'Checker', approver: 'Approver' };

/** A readable test case from a workflow (step names become actions, captured APIs the expected results). */
export function testCaseFromWorkflow(w: Workflow, key: string): TestCase {
  const who = (actor: string) => ROLE_VI[w.actors[actor]?.role ?? ''] ?? actor;
  const contexts = [...new Set(Object.values(w.actors).map((a) => a.context).filter((c): c is string => !!c))];
  return {
    key,
    title: w.name,
    source: { workflow: w.id },
    origin: 'recorded',
    reviewStatus: 'draft',
    preconditions: [
      `Có user cho các role: ${[...new Set(Object.values(w.actors).map((a) => a.role))].join(', ')}`,
      ...contexts.map((c) => `Có Service Agreement ${c}`),
    ],
    steps: w.steps.map((s) => ({
      actor: who(s.actor),
      action: s.name,
      expected: s.captured?.apis.length ? `Gọi thành công ${s.captured.apis.join(', ')}` : 'Màn hình hiển thị đúng, không có lỗi',
      screenshot: true,
    })),
  };
}

/** Next free TC-#### key. */
export function nextTestCaseKey(existing: string[]): string {
  const max = existing.map((k) => Number(k.slice(3))).filter(Number.isFinite).reduce((a, b) => Math.max(a, b), 0);
  return `TC-${String(max + 1).padStart(4, '0')}`;
}
