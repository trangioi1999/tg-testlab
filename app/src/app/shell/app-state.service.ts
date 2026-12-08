import { inject, Injectable, signal } from '@angular/core';
import { FIXTURES, type Environment, type Project, type RunSummary, type Status } from '@tg/shared';
import { API_CLIENT } from '../api/api-client.token';

@Injectable({ providedIn: 'root' })
export class AppStateService {
  private readonly api = inject(API_CLIENT);

  readonly status = signal<Status | null>(null);
  readonly project = signal<Project | null>(null);
  readonly environments = signal<Environment[]>([]);
  readonly selectedEnv = signal<string>('uat');
  readonly workflowsCount = signal<number>(0);
  readonly runningRun = signal<RunSummary | null>(null);
  readonly syncing = signal<boolean>(false);
  readonly currentUser = signal<string>(FIXTURES.currentUser);
  readonly initialized = signal<boolean>(false);

  async load(): Promise<void> {
    if (this.initialized()) return;
    this.initialized.set(true);
    await this.refresh();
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
        this.selectedEnv.set(envs[0]!.id);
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
