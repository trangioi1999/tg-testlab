import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { TestCaseSchema, type OpenApiSource, type Project, type PullResult, type RunNode, type TestCase, type TicketAnalysis, type Workflow } from '@tg/shared';
import { z } from 'zod';
import type { GitLabClient } from '../integrations/gitlab/gitlab-client.js';
import type { JiraClient } from '../integrations/jira/jira-client.js';
import { runClaude, type ClaudeOptions } from '../ai/claude.js';
import { serviceDir } from '../openapi/pull.js';

const exec = promisify(execFile);

export interface TicketInputs {
  rootDir: string;
  project: Project;
  jira: JiraClient;
  gitlab: GitLabClient;
  workflows: Workflow[];
  sources: OpenApiSource[];
  ai?: ClaudeOptions;
  /** Override for tests; default runs `nx show projects --affected` in frontend.localPath. */
  nxAffected?: (base: string, head: string) => Promise<string[] | null>;
}

/** Remote names from changed file paths: apps/<remote>/… (fallback when nx is not available). */
export function remotesFromFiles(files: string[]): string[] {
  return [...new Set(files.map((f) => /^apps\/([^/]+)\//.exec(f)?.[1]).filter((x): x is string => !!x))];
}

async function nxAffected(localPath: string | undefined, base: string, head: string): Promise<string[] | null> {
  if (!localPath) return null;
  try {
    const { stdout } = await exec('npx', ['nx', 'show', 'projects', '--affected', `--base=${base}`, `--head=${head}`, '--json'], { cwd: localPath, timeout: 120_000 });
    return z.array(z.string()).parse(JSON.parse(stdout));
  } catch {
    return null;
  }
}

async function lastPull(root: string, service: string): Promise<PullResult | null> {
  try { return JSON.parse(await readFile(join(serviceDir(root, service), 'last-pull.json'), 'utf8')) as PullResult; } catch { return null; }
}

const Drafts = z.array(z.object({ title: z.string(), preconditions: z.array(z.string()).default([]), steps: z.array(z.object({ actor: z.string(), action: z.string().min(1), expected: z.string().min(1) })).min(1) }));

async function aiDrafts(key: string, summary: string, acceptance: string[], ai?: ClaudeOptions): Promise<TestCase[]> {
  if (!ai || !acceptance.length) return [];
  try {
    const raw = await runClaude([
      `Viết test case thủ công bằng tiếng Việt cho ticket ${key}: ${summary}.`,
      'Tiêu chí chấp nhận:', ...acceptance.map((a) => `- ${a}`),
      'Mỗi tiêu chí một test case. Actor là Maker, Checker hoặc Approver.',
      'Trả về DUY NHẤT JSON: [{"title","preconditions":[],"steps":[{"actor","action","expected"}]}].',
    ].join('\n'), ai);
    return Drafts.parse(raw).map((d, i) => TestCaseSchema.parse({
      key: `TC-${String(9000 + i).padStart(4, '0')}`, title: d.title, source: { jira: key }, origin: 'ai-draft', reviewStatus: 'draft',
      preconditions: d.preconditions, steps: d.steps,
    }));
  } catch {
    return [];
  }
}

/**
 * Spec §8.4: Jira ticket → MRs mentioning it → changed files → affected remotes (nx, else apps/<remote>/)
 * and changed endpoints (last OpenAPI pull of the touched services) → workflows whose captured data covers them.
 */
export async function analyzeTicket(key: string, x: TicketInputs): Promise<TicketAnalysis> {
  const issue = await x.jira.getIssue(key);
  const repos = [x.project.frontend.repo, ...x.project.backend.map((b) => b.repo)];
  const refs = await x.gitlab.findMergeRequestsByKey(key, repos);
  const mrs: TicketAnalysis['mrs'] = [];
  const remotes = new Set<string>();
  const touchedServices = new Set<string>();
  for (const mr of refs) {
    const files = (await x.gitlab.mrChanges(mr.repo, mr.iid)).map((c) => c.newPath);
    mrs.push({ iid: mr.iid, repo: mr.repo, title: mr.title, state: mr.state, files });
    if (mr.repo === x.project.frontend.repo) {
      let fromNx: string[] | null = null;
      if (x.project.frontend.nx) {
        const r = await x.gitlab.mrRefs(mr.repo, mr.iid).catch(() => null);
        if (r) fromNx = await (x.nxAffected ?? ((b, h) => nxAffected(x.project.frontend.localPath, b, h)))(r.base, r.head);
      }
      for (const rmt of fromNx ?? remotesFromFiles(files)) remotes.add(rmt);
    }
    for (const b of x.project.backend) if (b.repo === mr.repo) touchedServices.add(b.service);
  }
  const apis = new Set<string>();
  for (const s of touchedServices) for (const c of (await lastPull(x.rootDir, s))?.changes ?? []) apis.add(`${c.method} ${c.path}`);

  const suggestions: TicketAnalysis['suggestions'] = [];
  const covered = new Set<string>();
  for (const w of x.workflows) {
    const wr = new Set(w.steps.flatMap((s) => s.captured?.remotes ?? []));
    const wa = new Set(w.steps.flatMap((s) => (s.captured?.apis ?? []).map((a) => a.replace(/\{[^}]+\}/g, '{}'))));
    const hitR = [...remotes].filter((r) => wr.has(r));
    const hitA = [...apis].filter((a) => wa.has(a.replace(/\{[^}]+\}/g, '{}')));
    if (!hitR.length && !hitA.length) continue;
    hitR.forEach((r) => covered.add(r));
    hitA.forEach((a) => covered.add(a));
    const why = [hitR.length ? `đi qua ${hitR.join(', ')}` : '', hitA.length ? `gọi ${hitA.join(', ')}` : ''].filter(Boolean).join('; ');
    suggestions.push({ kind: 'workflow', id: w.id, name: w.name, why: `Workflow ${why}`, selected: w.status === 'ready' });
  }
  for (const s of touchedServices) {
    const changed = (await lastPull(x.rootDir, s))?.changes.length ?? 0;
    suggestions.push({ kind: 'api', id: s, name: `API smoke ${s}`, why: changed ? `MR sửa service ${s}, ${changed} endpoint thay đổi ở lần kéo OpenAPI gần nhất` : `MR sửa service ${s}`, selected: true });
  }

  const uncovered = !refs.length
    ? [`Không tìm thấy MR nào nhắc tới ${key} trong 90 ngày qua. Chọn workflow bằng tay hoặc kiểm tra mã ticket trong tiêu đề MR.`]
    : [...remotes, ...apis].filter((v) => !covered.has(v)).map((v) => `${v} chưa có workflow nào đi qua`);

  return {
    ticket: { key: issue.key, summary: issue.summary, status: issue.status, acceptance: issue.acceptance },
    mrs,
    affected: { remotes: [...remotes], apis: [...apis], uncovered },
    suggestions,
    aiDrafts: await aiDrafts(issue.key, issue.summary, issue.acceptance, x.ai),
  };
}

/** "Workflow › Step: first line of error" for every failed node that carries an error. */
export function failuresOf(tree: RunNode[]): string[] {
  const out: string[] = [];
  const walk = (n: RunNode, path: string[]) => {
    if (n.status === 'failed' && n.error) out.push(`${[...path, n.label].join(' › ')}: ${n.error.message.split('\n')[0]}`);
    n.children.forEach((c) => walk(c, [...path, n.label]));
  };
  tree.forEach((n) => walk(n, []));
  return out;
}

/** Plain-text Jira comment for a finished run (spec §8.4: written by TestLab, posted with the user's token). */
export function runComment(run: { id: string; title: string; env: string; status: string; counts: { passed: number; failed: number; skipped: number }; by: string }, failures: string[]): string {
  return [
    `TG TestLab: ${run.title} trên ${run.env}: ${run.status === 'passed' ? 'ĐẠT' : 'KHÔNG ĐẠT'}.`,
    `${run.counts.passed} đạt, ${run.counts.failed} lỗi, ${run.counts.skipped} bỏ qua. Lần chạy ${run.id}, chạy bởi ${run.by}.`,
    ...(failures.length ? ['Lỗi:', ...failures.slice(0, 10).map((f) => `- ${f}`)] : []),
  ].join('\n');
}
