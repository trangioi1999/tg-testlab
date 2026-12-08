import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { USERNAME, type ImportPreview, type TestUser } from '@tg/shared';

export interface ImportRow { row: number; username: string; displayName: string; role: string; password: string; context: string; attributes: Record<string, string> }
export interface PendingImport { env: string; preview: ImportPreview; users: { user: TestUser; password: string }[]; expires: number }

const KNOWN = new Set(['username', 'displayname', 'role', 'password', 'context']);

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function parseXlsx(buf: Buffer): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (r) => {
    const values = (r.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? '' : String((v as { text?: string }).text ?? v)));
    rows.push(values);
  });
  return rows;
}

/** Table → rows keyed by header (case-insensitive). Extra columns become attributes. Row numbers are 1-based incl. header. */
export function toImportRows(table: string[][]): ImportRow[] {
  const [header, ...body] = table;
  if (!header) return [];
  const names = header.map((h) => h.trim());
  const out: ImportRow[] = [];
  body.forEach((cells, i) => {
    if (cells.every((c) => c.trim() === '')) return;
    const get = (k: string) => (cells[names.findIndex((n) => n.toLowerCase() === k)] ?? '').trim();
    const attributes: Record<string, string> = {};
    names.forEach((n, j) => { if (!KNOWN.has(n.toLowerCase()) && cells[j]?.trim()) attributes[n] = cells[j]!.trim(); });
    out.push({ row: i + 2, username: get('username'), displayName: get('displayname'), role: get('role'), password: get('password'), context: get('context'), attributes });
  });
  return out;
}

export function buildPreview(env: string, rows: ImportRow[], existing: Set<string>, roles: Set<string>): PendingImport {
  const seen = new Set(existing);
  const preview: ImportPreview = { previewId: randomUUID(), rows: [] };
  const users: PendingImport['users'] = [];
  for (const r of rows) {
    const base = { row: r.row, username: r.username, role: r.role };
    let message: string | undefined;
    let result: 'ok' | 'duplicate' | 'error' = 'ok';
    if (!r.username) message = 'Thiếu username';
    else if (/\s/.test(r.username)) message = 'Username có khoảng trắng';
    else if (!USERNAME.test(r.username)) message = 'Username có ký tự không hợp lệ';
    else if (!roles.has(r.role)) message = r.role ? `Role ${r.role} chưa có` : 'Thiếu role';
    else if (!r.password) message = 'Thiếu mật khẩu';
    if (message) result = 'error';
    else if (seen.has(r.username)) { result = 'duplicate'; message = 'Trùng, sẽ bỏ qua'; }
    preview.rows.push(message ? { ...base, result, message } : { ...base, result });
    if (result === 'ok') {
      seen.add(r.username);
      const user: TestUser = { username: r.username, displayName: r.displayName || r.username, attributes: r.attributes, passwordRef: `${env}/${r.username}` };
      if (r.context) user.defaultContext = r.context;
      users.push({ user, password: r.password });
    }
  }
  return { env, preview, users, expires: Date.now() + 30 * 60_000 };
}
