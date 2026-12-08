import { inject, Injectable, signal } from '@angular/core';
import { FIXTURES, type Environment, type Project, type RunSummary, type Status } from '@tg/shared';
import { API_CLIENT } from '../api/api-client.token';

@Injectable({ providedIn: 'root' })
export class AppStateService {
  private readonly api = inject(API_CLIENT);

  readonly status = signal<Status | null>(null);
  readonly project = signal<Project | null>(null);
  readonly environments = signal<Environment[]>([]);
  /** '' until the environment list has loaded; the choice is remembered on this machine. */
  readonly selectedEnv = signal<string>(localStorage.getItem('tl.env') ?? '');
  readonly workflowsCount = signal<number>(0);
  readonly runningRun = signal<RunSummary | null>(null);
  readonly syncing = signal<boolean>(false);
  readonly currentUser = signal<string>(FIXTURES.currentUser);
  readonly initialized = signal<boolean>(false);

  private loaded?: Promise<void>;

  load(): Promise<void> {
    this.initialized.set(true);
    this.loaded ??= this.refresh();
    return this.loaded;
  }

  /** The selected environment id, after the environment list is known ('' if the project has none). */
  async env(): Promise<string> {
    await this.load();
    return this.selectedEnv();
  }

  async refresh(): Promise<void> {
    const [statusRes, projRes, envsRes, wfsRes, runsRes] = await Promise.allSettled([
      this.api.status(),
      this.api.getProject(),
      this.api.listEnvironments(),
      this.api.listWorkflows(),
      this.api.listRuns(),
    ]);

    if (statusRes.status === 'fulfilled') {
      this.status.set(statusRes.value);
    }
    if (projRes.status === 'fulfilled') {
      this.project.set(projRes.value.data);
    }
    if (envsRes.status === 'fulfilled') {
      const envs = envsRes.value.items.map((i) => i.data);
      this.environments.set(envs);
      if (envs.length > 0 && !envs.some((e) => e.id === this.selectedEnv())) {
        // Nothing remembered: the team tests on UAT by default, else the first environment.
        this.selectedEnv.set((envs.find((e) => e.id === 'uat') ?? envs[0]!).id);
      }
    }
    if (wfsRes.status === 'fulfilled') {
      this.workflowsCount.set(wfsRes.value.items.length);
    }
    if (runsRes.status === 'fulfilled') {
      this.runningRun.set(runsRes.value.find((r) => r.status === 'running') ?? null);
    }
  }

  setEnv(envId: string): void {
    this.selectedEnv.set(envId);
    localStorage.setItem('tl.env', envId);
  }

  async syncGit(): Promise<void> {
    if (this.syncing()) return;
    this.syncing.set(true);
    try {
      await this.api.gitSync();
      const s = await this.api.status();
      this.status.set(s);
    } finally {
      this.syncing.set(false);
    }
  }
}
