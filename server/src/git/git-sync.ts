import { simpleGit, type SimpleGit } from 'simple-git';
import type { SyncResult } from '@tg/shared';

/**
 * Git as the database: every save is a local commit; sync = pull --rebase then push.
 * A rebase conflict is aborted so the working tree stays as it was, and the files are reported.
 */
export class GitSync {
  private readonly git: SimpleGit;
  private busy: Promise<unknown> = Promise.resolve();

  constructor(private readonly repoDir: string) {
    this.git = simpleGit({ baseDir: repoDir });
  }

  async status(): Promise<{ branch: string; pending: number; behind: number }> {
    const s = await this.git.status();
    return { branch: s.current ?? 'HEAD', pending: s.ahead, behind: s.behind };
  }

  async fetch(): Promise<void> {
    await this.git.fetch();
  }

  /** Commit exactly these repo-relative paths (added, modified or deleted). No-op if nothing changed. */
  commitPaths(paths: string[], message: string): Promise<void> {
    return this.exclusive(async () => {
      if (paths.length === 0) return;
      await this.git.raw(['add', '--all', '--', ...paths]);
      const staged = (await this.git.diff(['--cached', '--name-only', '--', ...paths])).trim();
      if (!staged) return;
      await this.git.commit(message, paths);
    });
  }

  sync(): Promise<SyncResult> {
    return this.exclusive(() => this.pullThenPush(true));
  }

  /** One auto-pull tick: skipped if the working tree has uncommitted changes to tracked files. */
  autoPullOnce(): Promise<'pulled' | 'skipped' | 'conflict'> {
    return this.exclusive(async () => {
      const s = await this.git.status();
      const dirty = s.files.some((f) => f.index !== '?' || f.working_dir !== '?');
      if (dirty) return 'skipped';
      const res = await this.pullThenPush(false);
      return res.conflicts.length ? 'conflict' : 'pulled';
    });
  }

  startAutoPull(intervalMs: number, onError: (e: unknown) => void = () => undefined): () => void {
    const timer = setInterval(() => { this.autoPullOnce().catch(onError); }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }

  private async pullThenPush(push: boolean): Promise<SyncResult> {
    await this.git.fetch();
    const upstream = '@{upstream}';
    const incoming = Number((await this.git.raw(['rev-list', '--count', `HEAD..${upstream}`])).trim());
    if (incoming > 0) {
      try {
        await this.git.raw(['rebase', '--autostash', upstream]);
      } catch {
        const conflicts = await this.conflictedFiles();
        await this.git.raw(['rebase', '--abort']).catch(() => undefined);
        return { pulled: 0, pushed: 0, conflicts };
      }
    }
    let pushed = 0;
    if (push) {
      pushed = Number((await this.git.raw(['rev-list', '--count', `${upstream}..HEAD`])).trim());
      if (pushed > 0) await this.git.push();
    }
    return { pulled: incoming, pushed, conflicts: [] };
  }

  private async conflictedFiles(): Promise<{ file: string }[]> {
    const out = await this.git.raw(['diff', '--name-only', '--diff-filter=U']);
    return out.split('\n').map((s) => s.trim()).filter(Boolean).map((file) => ({ file }));
  }

  private exclusive<R>(fn: () => Promise<R>): Promise<R> {
    const next = this.busy.then(fn, fn);
    this.busy = next.catch(() => undefined);
    return next;
  }

  get dir(): string {
    return this.repoDir;
  }
}
