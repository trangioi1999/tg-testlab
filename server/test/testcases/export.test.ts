import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { FIXTURES, type TestCase, type Workflow } from '@tg/shared';
import { exportMarkdown, exportXlsx } from '../../src/testcases/export.js';
import { nextTestCaseKey, testCaseFromWorkflow } from '../../src/testcases/from-workflow.js';

const cases = FIXTURES.testCases.map((t) => t.data) as TestCase[];

describe('test case export', () => {
  it('xlsx has one sheet per source with one row per step', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await exportXlsx(cases) as unknown as ArrayBuffer);
    const sources = new Set(cases.map((t) => ('workflow' in t.source ? t.source.workflow : 'jira' in t.source ? t.source.jira : t.source.openapi)));
    expect(wb.worksheets.length).toBe(sources.size);
    const first = cases.find((t) => 'workflow' in t.source && t.source.workflow === 'duyet-lenh-thanh-toan')!;
    const ws = wb.getWorksheet('duyet-lenh-thanh-toan')!;
    expect(ws.getRow(1).getCell(1).value).toBe('Mã');
    expect(ws.getRow(2).getCell(1).value).toBe(first.key);
    expect(ws.getRow(2).getCell(6).value).toBe(first.steps[0]!.action);
  });

  it('markdown groups by source and escapes pipes', () => {
    const md = exportMarkdown([{ ...cases[0]!, steps: [{ actor: 'Maker', action: 'Nhập a|b', expected: 'OK' }] }]);
    expect(md).toContain(`### ${cases[0]!.key} ${cases[0]!.title}`);
    expect(md).toContain('| 1 | Maker | Nhập a\\|b | OK |');
  });

  it('test case from workflow', () => {
    const w = FIXTURES.workflows[0]!.data as Workflow;
    const t = testCaseFromWorkflow(w, 'TC-0042');
    expect(t.steps).toHaveLength(w.steps.length);
    expect(t.source).toEqual({ workflow: w.id });
    expect(nextTestCaseKey(['TC-0001', 'TC-0009'])).toBe('TC-0010');
    expect(nextTestCaseKey([])).toBe('TC-0001');
  });
});
