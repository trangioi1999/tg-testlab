import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppStateService } from './app-state.service';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="topbar">
      <label class="env-label">
        Môi trường
        <select
          class="f env-select"
          [value]="selectedEnv()"
          (change)="onEnvChange($event)"
          aria-label="Môi trường"
        >
          @for (env of environments(); track env.id) {
            <option [value]="env.id">{{ env.name }}</option>
          }
        </select>
      </label>

      <button
        type="button"
        class="btn btn-sm sync-btn"
        [disabled]="syncing()"
        (click)="onSync()"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <path d="M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9"></path>
        </svg>
        <span>{{ syncText() }}</span>
        @if (hasPending()) {
          <span class="sync-action">Đồng bộ</span>
        }
      </button>

      <div class="topbar-right">
        @if (runningRun(); as run) {
          <a [routerLink]="['/runs', run.id]" class="pill ok running-pill">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-6.2-8.6"></path>
            </svg>
            Đang chạy: {{ run.title }}
          </a>
        }
        <span class="user-badge">
          <span aria-hidden="true" class="user-avatar">{{ userInitials() }}</span>
          {{ currentUser() }}
        </span>
      </div>
    </header>
  `,
  styles: `
    .topbar {
      min-height: 56px;
      box-sizing: border-box;
      background: var(--surface);
      border-bottom: 1px solid var(--line);
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 24px;
      font-family: var(--sans);
      font-size: 13px;
      color: var(--ink);
      flex-wrap: wrap;
    }
    .env-label {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--muted);
    }
    .env-select {
      height: 32px;
      font-weight: 600;
      color: var(--ink);
    }
    .sync-btn {
      gap: 8px;
    }
    .sync-action {
      color: var(--accent);
      font-weight: 600;
    }
    .topbar-right {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .running-pill {
      height: 30px;
      padding: 0 10px;
    }
    .user-badge {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--ink-2);
    }
    .user-avatar {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--tint);
      color: var(--accent);
      font-size: 12px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  `,
})
export class TopbarComponent implements OnInit {
  private readonly state = inject(AppStateService);

  readonly environments = this.state.environments;
  readonly selectedEnv = this.state.selectedEnv;
  readonly runningRun = this.state.runningRun;
  readonly syncing = this.state.syncing;
  readonly currentUser = this.state.currentUser;

  readonly pendingCount = computed(() => this.state.status()?.git.pending ?? 0);
  readonly hasPending = computed(() => this.pendingCount() > 0);
  readonly syncText = computed(() => {
    const p = this.pendingCount();
    return p > 0 ? `${p} thay đổi chưa đồng bộ` : 'Đã đồng bộ với GitLab';
  });
  readonly userInitials = computed(() =>
    this.currentUser()
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join(''),
  );

  ngOnInit(): void {
    void this.state.load();
  }

  onEnvChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.state.setEnv(select.value);
  }

  onSync(): void {
    void this.state.syncGit();
  }
}
