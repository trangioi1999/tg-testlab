import ExcelJS from 'exceljs';
import type { TestCase } from '@tg/shared';

const sourceOf = (t: TestCase) => ('workflow' in t.source ? t.source.workflow : 'jira' in t.source ? t.source.jira : t.source.openapi);

function groups(cases: TestCase[]): Map<string, TestCase[]> {
  const m = new Map<string, TestCase[]>();
  for (const t of [...cases].sort((a, b) => a.key.localeCompare(b.key))) m.set(sourceOf(t), [...(m.get(sourceOf(t)) ?? []), t]);
  return m;
}

/** One sheet per source (workflow, ticket or service); one row per step. */
export async function exportXlsx(cases: TestCase[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  for (const [source, list] of groups(cases)) {
    let name = source.replace(/[\\/?*[\]:]/g, '-').slice(0, 31);
    for (let i = 2; used.has(name); i++) name = `${source.slice(0, 28)}-${i}`;
    used.add(name);
    const ws = wb.addWorksheet(name);
    ws.columns = [
      { header: 'Mã', key: 'key', width: 10 }, { header: 'Tiêu đề', key: 'title', width: 40 },
      { header: 'Điều kiện', key: 'pre', width: 36 }, { header: 'Bước', key: 'no', width: 6 },
      { header: 'Người thực hiện', key: 'actor', width: 16 }, { header: 'Thao tác', key: 'action', width: 40 },
      { header: 'Kết quả mong đợi', key: 'expected', width: 44 }, { header: 'Trạng thái', key: 'status', width: 12 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const t of list) {
      t.steps.forEach((s, i) => ws.addRow({
        key: i === 0 ? t.key : '', title: i === 0 ? t.title : '', pre: i === 0 ? t.preconditions.join('\n') : '',
        no: i + 1, actor: s.actor, action: s.action, expected: s.expected,
        status: i === 0 ? (t.reviewStatus === 'reviewed' ? 'Đã duyệt' : 'Nháp') : '',
      }));
    }
    ws.eachRow((r) => { r.alignment = { vertical: 'top', wrapText: true }; });
  }
  if (!used.size) wb.addWorksheet('Test cases');
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function exportMarkdown(cases: TestCase[]): string {
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, '<br>');
  const out: string[] = ['# Test cases', ''];
  for (const [source, list] of groups(cases)) {
    out.push(`## ${source}`, '');
    for (const t of list) {
      out.push(`### ${t.key} ${t.title}`, '', `Trạng thái: ${t.reviewStatus === 'reviewed' ? 'Đã duyệt' : 'Nháp'}`, '');
      if (t.preconditions.length) out.push('Điều kiện:', '', ...t.preconditions.map((p) => `- ${p}`), '');
      out.push('| # | Người thực hiện | Thao tác | Kết quả mong đợi |', '|---|---|---|---|');
      t.steps.forEach((s, i) => out.push(`| ${i + 1} | ${cell(s.actor)} | ${cell(s.action)} | ${cell(s.expected)} |`));
      out.push('');
    }
  }
  return out.join('\n');
}
