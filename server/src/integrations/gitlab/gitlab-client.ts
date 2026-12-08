// GitLab REST v4 client. Request plumbing ported from task-pilot (src/sources/gitlab/gitlabClient.ts);
// methods are the ones TestLab needs: OpenAPI files, MRs by Jira key, MR diffs.
import { getJson, getText, postJson, type FetchLike, type HttpOptions } from '../http.js';

const PAGE_SIZE = 100;
const MR_HISTORY_DAYS = 90;

export interface GitLabClientOptions {
  baseUrl: string;
  token: string;
  fetch?: FetchLike;
  log?: (message: string) => void;
  timeoutMs?: number;
}

export interface GitLabUser { id: number; username: string; name?: string }
export interface TreeEntry { path: string; type: 'blob' | 'tree' }
export interface MergeRequestRef {
  repo: string;
  iid: number;
  title: string;
  state: 'opened' | 'merged' | 'closed';
  sourceBranch: string;
  targetBranch: string;
  webUrl: string;
}

interface RawMr {
  iid: number; title: string; description?: string | null; state: string;
  source_branch: string; target_branch: string; web_url: string;
  diff_refs?: { base_sha: string; head_sha: string; start_sha: string } | null;
}

/** Project IDs are used as-is; paths like "group/project" are URL-encoded as one segment. */
export function encodeProject(project: string): string {
  return encodeURIComponent(project.trim());
}

/** True if `text` mentions the Jira key as a whole token (BPA-1284 but not BPA-12845). */
export function mentionsKey(text: string | null | undefined, key: string): boolean {
  if (!text) return false;
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9])${escaped}(?![0-9])`, 'i').test(text);
}

export class GitLabClient {
  constructor(private readonly options: GitLabClientOptions) {}

  private http(): HttpOptions {
    return { headers: { 'PRIVATE-TOKEN': this.options.token }, fetch: this.options.fetch, log: this.options.log, timeoutMs: this.options.timeoutMs };
  }

  private url(path: string, params: Record<string, string | number> = {}): string {
    const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    return `${this.options.baseUrl}/api/v4${path}${query ? `?${query}` : ''}`;
  }

  private async get<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
    return (await getJson<T>(this.url(path, params), this.http())).data;
  }

  /** Follow GitLab pages until a short page, an empty X-Next-Page, or maxPages. */
  private async getAll<T>(path: string, params: Record<string, string | number>, maxPages: number): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const { data, headers } = await getJson<T[]>(this.url(path, { ...params, per_page: PAGE_SIZE, page }), this.http());
      items.push(...data);
      const next = headers.get('x-next-page');
      if (next === '' || (next === null && data.length < PAGE_SIZE)) break;
    }
    return items;
  }

  me(): Promise<GitLabUser> {
    return this.get<GitLabUser>('/user');
  }

  /** Every file and folder under `path` at `ref`, recursively. */
  async listTree(project: string, ref: string, path = ''): Promise<TreeEntry[]> {
    const params: Record<string, string> = { ref, recursive: 'true' };
    if (path) params['path'] = path;
    return this.getAll<TreeEntry>(`/projects/${encodeProject(project)}/repository/tree`, params, 20);
  }

  rawFile(project: string, ref: string, path: string): Promise<string> {
    return getText(this.url(`/projects/${encodeProject(project)}/repository/files/${encodeURIComponent(path)}/raw`, { ref }), this.http());
  }

  /** Latest commit sha of a branch. */
  async headCommit(project: string, ref: string): Promise<string> {
    const b = await this.get<{ commit: { id: string } }>(`/projects/${encodeProject(project)}/repository/branches/${encodeURIComponent(ref)}`);
    return b.commit.id;
  }

  /** MRs of the last 90 days in these projects whose title, source branch or description mention the key. */
  async findMergeRequestsByKey(key: string, projects: string[]): Promise<MergeRequestRef[]> {
    const since = new Date(Date.now() - MR_HISTORY_DAYS * 86_400_000).toISOString();
    const out: MergeRequestRef[] = [];
    for (const repo of projects) {
      const mrs = await this.getAll<RawMr>(`/projects/${encodeProject(repo)}/merge_requests`,
        { state: 'all', updated_after: since, order_by: 'updated_at', sort: 'desc' }, 3);
      for (const m of mrs) {
        if (mentionsKey(m.title, key) || mentionsKey(m.source_branch, key) || mentionsKey(m.description, key)) {
          out.push({
            repo, iid: m.iid, title: m.title,
            state: m.state === 'merged' ? 'merged' : m.state === 'closed' ? 'closed' : 'opened',
            sourceBranch: m.source_branch, targetBranch: m.target_branch, webUrl: m.web_url,
          });
        }
      }
    }
    return out;
  }

  /** Files changed by an MR. */
  async mrChanges(project: string, iid: number): Promise<{ oldPath: string; newPath: string }[]> {
    const diffs = await this.getAll<{ old_path: string; new_path: string }>(`/projects/${encodeProject(project)}/merge_requests/${iid}/diffs`, {}, 10);
    return diffs.map((d) => ({ oldPath: d.old_path, newPath: d.new_path }));
  }

  /** Base and head commits of an MR, for `nx affected --base --head` and OpenAPI diffs. */
  async mrRefs(project: string, iid: number): Promise<{ base: string; head: string }> {
    const m = await this.get<RawMr>(`/projects/${encodeProject(project)}/merge_requests/${iid}`);
    if (!m.diff_refs) throw new Error(`MR !${iid} chưa có diff_refs`);
    return { base: m.diff_refs.base_sha, head: m.diff_refs.head_sha };
  }

  /** Trigger a pipeline (used by the CI job docs; needs a trigger token, not a PAT). */
  async triggerPipeline(project: string, ref: string, triggerToken: string, variables: Record<string, string>): Promise<{ id: number; web_url: string }> {
    const body: Record<string, string> = { token: triggerToken, ref };
    for (const [k, v] of Object.entries(variables)) body[`variables[${k}]`] = v;
    return (await postJson<{ id: number; web_url: string }>(this.url(`/projects/${encodeProject(project)}/trigger/pipeline`), body, this.http())).data;
  }
}
