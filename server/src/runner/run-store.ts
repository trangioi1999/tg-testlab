import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RUN_ID, type RunDetail, type RunNode, type RunSummary } from '@tg/shared';

/** .testlab/runs/<RUN-xxxx>/{run.json, tree.json, artifacts/...}. Local to this machine. */
export class RunStore {
  private chains = new Map<string, Promise<void>>();

  constructor(readonly dir: string) {}

  runDir(id: string): string {
    if (!RUN_ID.test(id)) throw new Error(`Mã lần chạy không hợp lệ: ${id}`);
    return join(this.dir, id);
  }

  async ids(): Promise<string[]> {
    try {
      return (await readdir(this.dir)).filter((n) => RUN_ID.test(n));
    } catch {
      return [];
    }
  }

  async maxNumber(): Promise<number> {
    return Math.max(0, ...(await this.ids()).map((id) => Number(id.slice(4))));
  }

  /** Saves of one run are serialised, so the last call always wins. */
  save(summary: RunSummary, tree: RunNode[]): Promise<void> {
    const d = this.runDir(summary.id);
    const snapshot = [JSON.stringify(summary, null, 2), JSON.stringify(tree)] as const;
    const prev = this.chains.get(summary.id) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(async () => {
      await mkdir(d, { recursive: true });
      await atomic(join(d, 'run.json'), snapshot[0]);
      await atomic(join(d, 'tree.json'), snapshot[1]);
    });
    this.chains.set(summary.id, next);
    return next;
  }

  async get(id: string): Promise<RunDetail> {
    const d = this.runDir(id);
    const summary = JSON.parse(await readFile(join(d, 'run.json'), 'utf8')) as RunSummary;
    const tree = JSON.parse(await readFile(join(d, 'tree.json'), 'utf8').catch(() => '[]')) as RunNode[];
    return { summary, tree };
  }

  async list(): Promise<RunSummary[]> {
    const out: RunSummary[] = [];
    for (const id of await this.ids()) {
      try { out.push((await this.get(id)).summary); } catch { /* half-written run: skip */ }
    }
    return out;
  }

  /** Delete runs whose folder is older than `days`. */
  async prune(days: number): Promise<void> {
    const cutoff = Date.now() - days * 86_400_000;
    for (const id of await this.ids()) {
      const d = join(this.dir, id);
      if ((await stat(d)).mtimeMs < cutoff) await rm(d, { recursive: true, force: true });
    }
  }
}

async function atomic(path: string, text: string): Promise<void> {
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tmp, text);
  await rename(tmp, path);
}
