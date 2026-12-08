import { mkdtemp, mkdir, readdir, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RunEvent, RunNode, StartRunRequest } from '@tg/shared';
import { RunQueue, type Executor } from '../../src/runner/queue.js';
import { RunStore } from '../../src/runner/run-store.js';
import { runProcess } from '../../src/runner/process-job.js';

const req: StartRunRequest = { kind: 'workflow', env: 'uat', workflowIds: ['duyet-lenh-thanh-toan'] };
const node = (id: string, status: RunNode['status']): RunNode => ({ id, label: id, kind: 'workflow', status, durationMs: 1, artifacts: {}, children: [] });

let dir: string;
let store: RunStore;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tl-runs-'));
  store = new RunStore(dir);
});

async function collect(it: AsyncIterable<RunEvent>): Promise<RunEvent[]> {
  const out: RunEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe('RunQueue', () => {
  it('runs a job to passed, with counts from the tree and a persisted summary', async () => {
    const exec: Executor = async (_s, _d, emit) => { emit({ type: 'node', node: node('a', 'passed') }); emit({ type: 'node', node: node('b', 'skipped') }); return 'passed'; };
    const q = new RunQueue(store, exec);
    const s = q.enqueue(req, 'Minh Anh');
    expect(s).toMatchObject({ id: 'RUN-0001', status: 'queued', by: 'Minh Anh' });
    const events = await collect(q.events(s.id));
    const end = events.at(-1)!;
    expect(end).toMatchObject({ type: 'ended', summary: { status: 'passed', counts: { passed: 1, failed: 0, skipped: 1 } } });
    expect((await store.get(s.id)).tree).toHaveLength(2);
    expect(q.enqueue(req, 'x').id).toBe('RUN-0002');
  });

  it('a crashing job ends failed, keeps its partial tree, and the next run starts', async () => {
    let calls = 0;
    const exec: Executor = async (_s, _d, emit) => {
      calls++;
      if (calls === 1) { emit({ type: 'node', node: node('a', 'passed') }); throw new Error('child exited with code 1'); }
      return 'passed';
    };
    const q = new RunQueue(store, exec);
    const first = q.enqueue(req, 'u');
    const second = q.enqueue(req, 'u');
    expect(q.get(second.id)!.status).toBe('queued');
    const e1 = await collect(q.events(first.id));
    expect(e1.at(-1)).toMatchObject({ type: 'ended', summary: { status: 'failed' } });
    expect(e1.some((e) => e.type === 'log' && e.line.includes('code 1'))).toBe(true);
    const saved = (await store.get(first.id)).tree;
    expect(saved.map((n) => n.id)).toEqual(['a', 'run-error']);
    expect(saved[1]!.error!.message).toBe('Lần chạy lỗi: child exited with code 1');
    expect((await collect(q.events(second.id))).at(-1)).toMatchObject({ summary: { status: 'passed' } });
  });

  it('times out with "Quá thời gian" and cancels on request', async () => {
    const hang: Executor = (_s, _d, _e, signal) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    const q = new RunQueue(store, hang, { timeoutMs: 50 });
    const t = q.enqueue(req, 'u');
    const ev = await collect(q.events(t.id));
    expect(ev.at(-1)).toMatchObject({ summary: { status: 'failed' } });
    expect(ev.some((e) => e.type === 'log' && e.line.includes('Quá thời gian'))).toBe(true);

    const q2 = new RunQueue(store, hang, { timeoutMs: 10_000 });
    const c = q2.enqueue(req, 'u');
    const waiting = collect(q2.events(c.id));
    setTimeout(() => q2.cancel(c.id), 20);
    expect((await waiting).at(-1)).toMatchObject({ summary: { status: 'cancelled' } });

    const q3 = new RunQueue(store, hang, { timeoutMs: 10_000 });
    const busy = q3.enqueue(req, 'u');
    const queued = q3.enqueue(req, 'u');
    q3.cancel(queued.id);
    expect(q3.get(queued.id)!.status).toBe('cancelled');
    q3.cancel(busy.id);
  });

  it('lists runs newest first, including runs from earlier sessions', async () => {
    const q = new RunQueue(store, async () => 'passed');
    await collect(q.events(q.enqueue(req, 'u').id));
    const fresh = new RunQueue(new RunStore(dir), async () => 'passed');
    await fresh.init();
    const b = fresh.enqueue(req, 'u');
    await collect(fresh.events(b.id));
    expect((await fresh.list()).map((r) => r.id)).toEqual(['RUN-0002', 'RUN-0001']);
  });

  it('prunes runs older than keepRunsDays', async () => {
    const old = join(dir, 'RUN-0001');
    await mkdir(old);
    await writeFile(join(old, 'run.json'), '{}');
    const past = new Date(Date.now() - 40 * 86_400_000);
    await utimes(old, past, past);
    await mkdir(join(dir, 'RUN-0002'));
    await store.prune(30);
    expect(await readdir(dir)).toEqual(['RUN-0002']);
  });
});

describe('runProcess', () => {
  it('forwards IPC messages and stdout lines, reports the exit code', async () => {
    const msgs: unknown[] = [];
    const lines: string[] = [];
    const r = await runProcess({
      cmd: process.execPath, args: ['-e', 'process.send({type:"log",line:"hi"}); console.log("out-line"); setTimeout(()=>process.exit(3), 20)'],
      onMessage: (m) => msgs.push(m), onLine: (l) => lines.push(l),
    });
    expect(r.code).toBe(3);
    expect(msgs).toEqual([{ type: 'log', line: 'hi' }]);
    expect(lines).toContain('out-line');
  });

  it('kills the child when the signal aborts', async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 50);
    const started = Date.now();
    const r = await runProcess({ cmd: process.execPath, args: ['-e', 'setInterval(()=>{}, 1000)'], signal: ac.signal });
    expect(r.aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
