// Jira REST client for Cloud (API v3, Basic email:token) and Server/Data Center (API v2, Bearer PAT).
// Ported from task-pilot (src/sources/jira/jiraClient.ts), reduced to what TestLab needs.
import { getJson, postJson, type FetchLike, type HttpOptions } from '../http.js';
import { adfToText } from './adf.js';

export interface JiraClientOptions {
  deployment: 'cloud' | 'server';
  baseUrl: string;
  /** Server: the PAT. Cloud: "email:apiToken" (stored that way in the keychain). */
  token: string;
  fetch?: FetchLike;
  log?: (message: string) => void;
  timeoutMs?: number;
}

export interface JiraUser { accountId?: string; name?: string; key?: string; displayName?: string }
export interface JiraIssue { key: string; summary: string; status: string; descriptionText: string; acceptance: string[] }

interface RawIssue { key: string; fields: { summary?: string; description?: unknown; status?: { name?: string } } }

const AC_HEADING = /^\s*(?:h\d\.\s*)?(?:#+\s*)?(?:\*\*)?(acceptance criteria|tiêu chí chấp nhận|ac)(?:\*\*)?\s*:?\s*$/i;
const ITEM = /^\s*(?:\d+[.)]|[-*•#])\s+(.*\S)\s*$/;

/** Numbered or bulleted lines right under an "Acceptance criteria" (or "AC") heading, until a blank line after items. */
export function extractAcceptance(description: string): string[] {
  const lines = description.split(/\r?\n/);
  const start = lines.findIndex((l) => AC_HEADING.test(l));
  if (start < 0) return [];
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const m = ITEM.exec(line);
    if (m) items.push(m[1]!);
    else if (line.trim() === '' && items.length === 0) continue;
    else break;
  }
  return items;
}

export class JiraClient {
  constructor(private readonly options: JiraClientOptions) {}

  private get api(): string {
    return `/rest/api/${this.options.deployment === 'cloud' ? '3' : '2'}`;
  }

  private http(): HttpOptions {
    const auth = this.options.deployment === 'cloud'
      ? `Basic ${Buffer.from(this.options.token, 'utf8').toString('base64')}`
      : `Bearer ${this.options.token}`;
    return { headers: { Authorization: auth }, fetch: this.options.fetch, log: this.options.log, timeoutMs: this.options.timeoutMs };
  }

  async myself(): Promise<JiraUser> {
    return (await getJson<JiraUser>(`${this.options.baseUrl}${this.api}/myself`, this.http())).data;
  }

  async getIssue(key: string): Promise<JiraIssue> {
    const url = `${this.options.baseUrl}${this.api}/issue/${encodeURIComponent(key)}?fields=summary,description,status`;
    const raw = (await getJson<RawIssue>(url, this.http())).data;
    const descriptionText = adfToText(raw.fields.description);
    return {
      key: raw.key,
      summary: raw.fields.summary ?? '',
      status: raw.fields.status?.name ?? '',
      descriptionText,
      acceptance: extractAcceptance(descriptionText),
    };
  }

  async addComment(key: string, bodyText: string): Promise<void> {
    const body = this.options.deployment === 'cloud'
      ? { body: { type: 'doc', version: 1, content: bodyText.split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) } }
      : { body: bodyText };
    await postJson(`${this.options.baseUrl}${this.api}/issue/${encodeURIComponent(key)}/comment`, body, this.http());
  }
}
