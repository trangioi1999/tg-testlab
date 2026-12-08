import type { RunEvent, RunNode, RunSummary, SessionMode, StartRunRequest } from '@tg/shared';
import type { RunStore } from './run-store.js';

/** Runs one job. Emits events while running; resolves passed/failed; rejects on crash or abort. */
export type Executor = (summary: RunSummary, runDir: string, emit: (e: RunEvent) => void, signal: AbortSignal) => Promise<'passed' | 'failed'>;

interface Live {
  summary: RunSummary;
  req: StartRunRequest;
  tree: RunNode[];
  history: RunEvent[];
  listeners: Set<() => void>;
  abort: AbortController;
  done: boolean;
  finishing?: boolean;
}

export interface QueueOptions { timeoutMs?: number; defaultSessionMode?: SessionMode; now?: () => Date }

const TITLE: Record<StartRunRequest['kind'], (r: StartRunRequest) => string> = {
  workflow: (r) => `Workflow: ${(r.workflowIds ?? []).join(', ')}`,
  api: (r) => `Smoke ${(r.services ?? ['tất cả service']).join(', ')}`,
  ticket: (r) => `Ticket ${r.ticket ?? ''}`,
};

/** In-memory job queue, one job at a time (spec §10). Every state change is persisted by RunStore. */
export class RunQueue {
  private runs = new Map<string, Live>();
  private pending: string[] = [];
  private running: string | null = null;
  private seq = 0;

  constructor(private readonly store: RunStore, private readonly execute: Executor, private readonly opts: QueueOptions = {}) {}

  async init(): Promise<void> {
    this.seq = await this.store.maxNumber();
  }

  enqueue(req: StartRunRequest, by: string, title?: string): RunSummary {
    this.seq++;
    const id = `RUN-${String(this.seq).padStart(4, '0')}`;
    const summary: RunSummary = {
      id, kind: req.kind, title: title ?? TITLE[req.kind](req), env: req.env, status: 'queued',
      counts: { passed: 0, failed: 0, skipped: 0 }, startedAt: (this.opts.now?.() ?? new Date()).toISOString(), by,
      sessionMode: req.sessionMode ?? this.opts.defaultSessionMode ?? 'same-window',
    };
    this.runs.set(id, { summary, req, tree: [], history: [], listeners: new Set(), abort: new AbortController(), done: false });
    this.pending.push(id);
    void this.store.save(summary, []);
    queueMicrotask(() => this.pump());
    return summary;
  }

  get(id: string): RunSummary | undefined {
    return this.runs.get(id)?.summary;
  }

  request(id: string): StartRunRequest | undefined {
    return this.runs.get(id)?.req;
  }

  async list(): Promise<RunSummary[]> {
    const disk = await this.store.list();
    const byId = new Map(disk.map((s) => [s.id, s]));
    for (const r of this.runs.values()) byId.set(r.summary.id, r.summary);
    return [...byId.values()].sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
  }

  cancel(id: string): void {
    const r = this.runs.get(id);
    if (!r || r.done) return;
    if (this.pending.includes(id)) {
      this.pending = this.pending.filter((x) => x !== id);
      r.summary = { ...r.summary, status: 'cancelled' };
      void this.finish(r, 'cancelled');
      return;
    }
    r.abort.abort(new CancelError());
  }

  /** History so far, then live events until the run ends. */
  async *events(id: string): AsyncIterable<RunEvent> {
    const r = this.runs.get(id);
    if (!r) {
      const { summary } = await this.store.get(id);
      yield { type: 'ended', summary };
      return;
    }
    let i = 0;
    while (true) {
      while (i < r.history.length) yield r.history[i++]!;
      if (r.done) return;
      await new Promise<void>((res) => { const f = () => { r.listeners.delete(f); res(); }; r.listeners.add(f); });
    }
  }

  private emit(r: Live, e: RunEvent): void {
    if (e.type === 'node') {
      const idx = r.tree.findIndex((n) => n.id === e.node.id);
      if (idx >= 0) r.tree[idx] = e.node;
      else r.tree.push(e.node);
    }
    r.history.push(e);
    for (const l of [...r.listeners]) l();
  }

  private pump(): void {
    if (this.running) return;
    const id = this.pending.shift();
    if (!id) return;
    const r = this.runs.get(id)!;
    this.running = id;
    r.summary.status = 'running';
    this.emit(r, { type: 'status', status: 'running' });
    void this.store.save(r.summary, r.tree);

    const timeoutMs = this.opts.timeoutMs ?? 60 * 60_000;
    const timer = setTimeout(() => r.abort.abort(new TimeoutError(timeoutMs)), timeoutMs);
    const persist = setInterval(() => { void this.store.save(r.summary, r.tree); }, 2000);

    this.execute(r.summary, this.store.runDir(id), (e) => this.emit(r, e), r.abort.signal)
      .then((result) => this.finish(r, result))
      .catch((err: unknown) => {
        if (err instanceof CancelError) return this.finish(r, 'cancelled');
        const msg = err instanceof TimeoutError ? `Quá thời gian (${Math.round(err.ms / 60_000) || '<1'} phút), đã dừng lần chạy.` : `Lần chạy lỗi: ${(err as Error).message ?? String(err)}`;
        this.emit(r, { type: 'log', line: msg });
        // Persist the reason as a node, so the run page shows it (logs are not saved).
        this.emit(r, { type: 'node', node: { id: 'run-error', label: 'Lần chạy', kind: 'workflow', status: 'failed', durationMs: 0, error: { message: msg }, artifacts: {}, children: [] } });
        return this.finish(r, 'failed');
      })
      .finally(async () => {
        clearTimeout(timer);
        clearInterval(persist);
        this.running = null;
        this.pump();
      });
  }

  private async finish(r: Live, status: 'passed' | 'failed' | 'cancelled'): Promise<void> {
    if (r.finishing) return;
    r.finishing = true;
    const counts = { passed: 0, failed: 0, skipped: 0 };
    for (const n of r.tree) {
      if (n.status === 'passed') counts.passed++;
      else if (n.status === 'failed') counts.failed++;
      else if (n.status === 'skipped') counts.skipped++;
    }
    r.summary = { ...r.summary, status, counts, finishedAt: (this.opts.now?.() ?? new Date()).toISOString() };
    this.emit(r, { type: 'status', status });
    await this.store.save(r.summary, r.tree).catch(() => undefined);
    this.emit(r, { type: 'ended', summary: r.summary });
    r.done = true;
    for (const l of [...r.listeners]) l();
  }
}

class CancelError extends Error {
  constructor() { super('cancelled'); }
}

class TimeoutError extends Error {
  constructor(readonly ms: number) { super('timeout'); }
}
