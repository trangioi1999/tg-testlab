import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Environment, LiveCommand, LiveEvent, Workflow } from '@tg/shared';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { SessionManager, type ActorCredentials } from '../session/session-manager.js';
import { draftFile, generateLocator, type ElementInfo, type RecordedAction } from './locator.js';
import { normalizeApiPath, remoteFromUrl } from './network.js';
import { RECORDER_SCRIPT } from './recorder-script.js';

export interface LiveSessionOptions {
  id: string;
  workflow: Workflow;
  env: Environment;
  credentials: (actor: string) => Promise<ActorCredentials>;
  /** .testlab/drafts */
  draftsDir: string;
  /** OpenAPI path templates of every service, for normalising captured API paths. */
  apiTemplates: string[];
  /** Persist the workflow with merged `captured` (and commit). */
  saveWorkflow: (w: Workflow) => Promise<void>;
  /** Run a registered step function (autoRunStep). */
  runStep?: (run: string, page: Page, withData: Record<string, unknown>) => Promise<void>;
  headless?: boolean;
}

interface StepState { actions: RecordedAction[]; fragile: number; routes: Set<string>; remotes: Set<string>; apis: Set<string>; username?: string; hasGoto: boolean }

/**
 * One recording session (spec §8.1): a visible Chromium in same-window mode, the injected recorder,
 * network/route/remote capture per step, drafts and `captured` saved on stop.
 */
export class LiveSession {
  readonly id: string;
  private browser?: Browser;
  private context?: BrowserContext;
  page?: Page;
  private sessions: SessionManager;
  private history: LiveEvent[] = [];
  private listeners = new Set<() => void>();
  private started = Date.now();
  private stepIndex = 0;
  private actor?: string;
  private recording = true;
  private busy = false;
  private lastRemote?: string;
  private steps: StepState[];
  ended = false;

  constructor(private readonly o: LiveSessionOptions) {
    this.id = o.id;
    this.sessions = new SessionManager(o.env, o.credentials);
    this.steps = o.workflow.steps.map(() => ({ actions: [], fragile: 0, routes: new Set(), remotes: new Set(), apis: new Set(), hasGoto: false }));
  }

  async start(): Promise<void> {
    this.browser = await chromium.launch({ headless: this.o.headless ?? false, ...(process.env['PW_CHANNEL'] ? { channel: process.env['PW_CHANNEL'] } : {}) });
    this.context = await this.browser.newContext({ baseURL: this.o.env.appOrigin, viewport: { width: 1440, height: 900 } });
    await this.context.exposeBinding('__tlRecord', (_src, payload: { act: RecordedAction['act']; el: ElementInfo; value?: string }) => this.onRecord(payload));
    await this.context.addInitScript(RECORDER_SCRIPT);
    this.page = await this.context.newPage();
    this.page.on('response', (r) => this.onResponse(r.url(), r.request().method(), r.status(), r.request().resourceType()));
    this.page.on('framenavigated', (f) => { if (f === this.page?.mainFrame()) this.onNavigate(f.url()); });
    this.browser.on('disconnected', () => { if (!this.ended) void this.finish(false); });
    await this.command({ type: 'gotoStep', index: 0 });
  }

  async command(cmd: LiveCommand): Promise<void> {
    if (this.ended) throw new Error('Live session đã kết thúc');
    try {
      switch (cmd.type) {
        case 'record': this.recording = cmd.on; break;
        case 'switch': await this.switchActor(cmd.actor); break;
        case 'gotoStep': await this.gotoStep(cmd.index); break;
        case 'autoRunStep': await this.autoRun(cmd.index); break;
        case 'stop': await this.finish(true); break;
      }
    } catch (e) {
      this.emit({ type: 'error', error: { code: (e as { code?: string }).code === 'NO_SERVICE_AGREEMENT' ? 'NO_SERVICE_AGREEMENT' : 'AUTH_FAILED', message: (e as Error).message } });
      throw e;
    }
  }

  async *events(): AsyncIterable<LiveEvent> {
    let i = 0;
    while (true) {
      while (i < this.history.length) yield this.history[i++]!;
      if (this.ended) return;
      await new Promise<void>((r) => { const f = () => { this.listeners.delete(f); r(); }; this.listeners.add(f); });
    }
  }

  private emit(e: LiveEvent): void {
    this.history.push(e);
    for (const l of [...this.listeners]) l();
  }

  private t(): number {
    return Date.now() - this.started;
  }

  private async switchActor(actor: string): Promise<void> {
    if (!this.page) return;
    this.busy = true;
    try {
      await this.flush();
      const s = await this.sessions.switchTo(actor, this.page, 'same-window');
      this.actor = actor;
      this.steps[this.stepIndex]!.username = s.username;
      this.emit({ type: 'switched', actor, username: s.username, ...(s.contextName ? { context: s.contextName } : {}) });
    } finally {
      this.busy = false;
    }
  }

  private async gotoStep(index: number): Promise<void> {
    const step = this.o.workflow.steps[index];
    if (!step) throw new Error(`Không có bước ${index + 1}`);
    if (index !== this.stepIndex) await this.saveStepShot(this.stepIndex);
    this.stepIndex = index;
    if (step.actor !== this.actor) await this.switchActor(step.actor);
    else this.steps[index]!.username ??= this.steps.find((s) => s.username)?.username;
  }

  private async autoRun(index: number): Promise<void> {
    const step = this.o.workflow.steps[index];
    if (!step || !this.page) return;
    if (!this.o.runStep) throw new Error('Chưa hỗ trợ tự chạy bước');
    await this.gotoStep(index);
    const was = this.recording;
    this.recording = false;
    try { await this.o.runStep(step.run, this.page, step.with ?? {}); } finally { this.recording = was; }
  }

  private onRecord(p: { act: RecordedAction['act']; el: ElementInfo; value?: string }): void {
    if (!this.recording || this.busy || !this.page) return;
    const st = this.steps[this.stepIndex]!;
    if (!st.hasGoto) {
      const path = new URL(this.page.url()).pathname;
      st.hasGoto = true;
      const g: RecordedAction = { act: 'goto', locator: `goto('${path}')` };
      st.actions.push(g);
      this.emit({ type: 'action', stepIndex: this.stepIndex, t: this.t(), act: 'goto', locator: g.locator, fragile: false, label: path });
    }
    const loc = generateLocator(p.el);
    const a: RecordedAction = { act: p.act === 'uncheck' ? 'uncheck' : p.act, locator: loc.code, ...(p.value !== undefined ? { value: p.value } : {}) };
    st.actions.push(a);
    if (loc.fragile) st.fragile++;
    const act = (p.act === 'press' || p.act === 'uncheck' ? 'click' : p.act) as 'goto' | 'click' | 'fill' | 'select' | 'check' | 'expect';
    this.emit({ type: 'action', stepIndex: this.stepIndex, t: this.t(), act, locator: loc.code, fragile: loc.fragile, ...(p.value !== undefined ? { value: p.value } : {}), ...(p.el.name || p.el.text ? { label: p.el.name ?? p.el.text! } : {}) });
  }

  private onResponse(url: string, method: string, status: number, type: string): void {
    const remote = remoteFromUrl(url);
    if (remote) { this.lastRemote = remote; this.steps[this.stepIndex]!.remotes.add(remote); return; }
    if (this.busy || (type !== 'fetch' && type !== 'xhr')) return;
    const base = new URL(this.o.env.apiBaseUrl);
    const u = new URL(url);
    const prefix = base.pathname.replace(/\/$/, '');
    if (u.origin !== base.origin || !u.pathname.startsWith(prefix + '/')) return;
    const path = u.pathname.slice(prefix.length);
    const norm = normalizeApiPath(path, this.o.apiTemplates);
    const m = method.toUpperCase() as 'GET';
    this.steps[this.stepIndex]!.apis.add(`${m} ${norm}`);
    this.emit({ type: 'api', stepIndex: this.stepIndex, method: m, path: path + u.search, status });
  }

  private onNavigate(url: string): void {
    if (this.busy) return;
    const u = new URL(url);
    if (u.origin !== new URL(this.o.env.appOrigin).origin) return;
    const path = u.pathname;
    this.steps[this.stepIndex]!.routes.add(path);
    this.emit({ type: 'route', stepIndex: this.stepIndex, path, ...(this.lastRemote ? { remote: this.lastRemote } : {}) });
  }

  private async flush(): Promise<void> {
    await this.page?.evaluate(() => (window as unknown as { __tlFlush?: () => void }).__tlFlush?.()).catch(() => undefined);
  }

  private async saveStepShot(index: number): Promise<void> {
    if (!this.page || !this.steps[index]!.actions.length) return;
    await this.flush();
    const step = this.o.workflow.steps[index]!;
    const dir = join(this.o.draftsDir, this.o.workflow.id);
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${step.id}.png`);
    await this.page.screenshot({ path: file }).catch(() => undefined);
    this.emit({ type: 'stepSaved', stepIndex: index, screenshot: `${this.o.workflow.id}/${step.id}.png` });
  }

  private async finish(save: boolean): Promise<void> {
    if (this.ended) return;
    if (save) {
      await this.saveStepShot(this.stepIndex);
      const wf = structuredClone(this.o.workflow);
      const dir = join(this.o.draftsDir, wf.id);
      await mkdir(dir, { recursive: true });
      const recordedAt = new Date().toISOString();
      for (const [i, st] of this.steps.entries()) {
        const step = wf.steps[i]!;
        if (st.actions.length) {
          await writeFile(join(dir, `${step.id}.ts`), draftFile({ workflowId: wf.id, stepId: step.id, run: step.run, username: st.username ?? '?', recordedAt, actions: st.actions }));
        }
        if (st.routes.size || st.remotes.size || st.apis.size) {
          const prev = step.captured ?? { routes: [], remotes: [], apis: [] };
          step.captured = {
            routes: [...new Set([...prev.routes, ...st.routes])],
            remotes: [...new Set([...prev.remotes, ...st.remotes])],
            apis: [...new Set([...prev.apis, ...st.apis])],
          };
        }
      }
      await this.o.saveWorkflow(wf);
    }
    this.ended = true;
    this.emit({ type: 'ended' });
    await this.browser?.close().catch(() => undefined);
  }
}
