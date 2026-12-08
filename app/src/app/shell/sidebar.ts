import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AppStateService } from './app-state.service';

interface NavItem {
  id: string;
  label: string;
  route: string;
  exact: boolean;
  icon: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Kiểm thử',
    items: [
      {
        id: 'overview',
        label: 'Tổng quan',
        route: '/',
        exact: true,
        icon: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
      },
      {
        id: 'workflows',
        label: 'Workflows',
        route: '/workflows',
        exact: false,
        icon: 'M5 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 22a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 6v5a3 3 0 0 0 3 3h8a3 3 0 0 1 3 3v1',
      },
      {
        id: 'tickets',
        label: 'Test theo ticket',
        route: '/tickets',
        exact: false,
        icon: 'M3 8a2 2 0 0 0 0 4v5h18v-5a2 2 0 0 1 0-4V3H3zM9 3v18',
      },
      {
        id: 'api',
        label: 'API specs',
        route: '/api-specs',
        exact: false,
        icon: 'M8 3H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2M16 3h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2',
      },
      {
        id: 'runs',
        label: 'Lần chạy',
        route: '/runs',
        exact: false,
        icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 8l6 4-6 4z',
      },
      {
        id: 'cases',
        label: 'Test cases',
        route: '/test-cases',
        exact: false,
        icon: 'M3 6l2 2 4-4M3 14l2 2 4-4M13 6h8M13 14h8M13 20h8',
      },
    ],
  },
  {
    label: 'Thiết lập',
    items: [
      {
        id: 'users',
        label: 'Test users và roles',
        route: '/users',
        exact: false,
        icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7.5M22 21v-1a6 6 0 0 0-4-5.6',
      },
      {
        id: 'settings',
        label: 'Cài đặt',
        route: '/settings',
        exact: false,
        icon: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4',
      },
    ],
  },
];

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Điều hướng chính" class="sidebar">
      <a routerLink="/" class="brand">
        <span class="brand-mark">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"></path>
          </svg>
        </span>
        <span class="brand-text">
          <span class="brand-name">TG TestLab</span>
          <span class="brand-sub">Dự án {{ projectName() }}</span>
        </span>
      </a>

      @for (group of groups; track group.label) {
        <div class="nav-group">
          <div class="nav-group-label">{{ group.label }}</div>
          @for (item of group.items; track item.id) {
            <a
              [routerLink]="item.route"
              routerLinkActive="active"
              [routerLinkActiveOptions]="{ exact: item.exact }"
              ariaCurrentWhenActive="page"
              class="nav-link"
              data-nav-item
              [attr.data-nav-label]="item.label"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="nav-icon">
                <path [attr.d]="item.icon"></path>
              </svg>
              <span class="nav-label">{{ item.label }}</span>
              @if (item.id === 'workflows' && workflowsCount() > 0) {
                <span class="num nav-count">{{ workflowsCount() }}</span>
              }
              @if (item.id === 'runs' && hasRunningRun()) {
                <span class="num nav-count">1 đang chạy</span>
              }
            </a>
          }
        </div>
      }

      <div class="sidebar-footer">
        <span>Chạy trên máy này: <span class="mono">localhost:4321</span></span>
        <span>Repo <span class="mono">tg-testlab</span>, nhánh <span class="mono">{{ branch() }}</span></span>
      </div>
    </nav>
  `,
  styles: `
    .sidebar {
      width: 232px;
      min-height: 100vh;
      height: 100%;
      box-sizing: border-box;
      background: var(--side);
      border-right: 1px solid var(--line);
      font-family: var(--sans);
      display: flex;
      flex-direction: column;
      padding: 16px 12px;
      gap: 20px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 2px 8px;
      color: var(--ink);
    }
    .brand-mark {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: var(--accent);
      color: var(--on-accent);
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 30px;
    }
    .brand-text {
      display: flex;
      flex-direction: column;
      line-height: 1.25;
    }
    .brand-name {
      font-weight: 700;
      font-size: 15px;
    }
    .brand-sub {
      font-size: 12px;
      color: var(--muted);
    }
    .nav-group {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .nav-group-label {
      font-size: 12px;
      color: var(--muted);
      padding: 0 10px 6px;
    }
    .nav-link {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 34px;
      padding: 0 10px;
      border-radius: 8px;
      font-size: 13.5px;
      text-decoration: none;
      color: var(--ink-2);
      font-weight: 500;
    }
    .nav-link:hover {
      background: var(--surface);
      color: var(--ink);
    }
    .nav-link.active {
      background: var(--surface);
      color: var(--accent);
      font-weight: 600;
      box-shadow: inset 0 0 0 1px var(--line);
    }
    .nav-icon {
      flex: 0 0 16px;
    }
    .nav-label {
      flex: 1 1 auto;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .nav-count {
      font-size: 12px;
      color: var(--muted);
    }
    .sidebar-footer {
      margin-top: auto;
      border-top: 1px solid var(--line);
      padding: 12px 10px 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      color: var(--muted);
    }
  `,
})
export class SidebarComponent implements OnInit {
  private readonly state = inject(AppStateService);

  readonly groups = NAV_GROUPS;
  readonly projectName = computed(() => this.state.project()?.name ?? 'BPA');
  readonly workflowsCount = this.state.workflowsCount;
  readonly hasRunningRun = computed(() => this.state.runningRun() !== null);
  readonly branch = computed(() => this.state.status()?.git.branch ?? 'main');

  ngOnInit(): void {
    void this.state.load();
  }
}
