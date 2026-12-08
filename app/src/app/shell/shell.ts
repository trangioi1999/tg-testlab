import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from './sidebar';
import { TopbarComponent } from './topbar';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, SidebarComponent, TopbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="shell-layout">
      <div class="shell-side">
        <app-sidebar />
      </div>
      <div class="shell-main">
        <app-topbar />
        <main class="shell-content">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: `
    .shell-layout {
      display: flex;
      flex-wrap: wrap;
      min-height: 100vh;
      background: var(--bg);
    }
    .shell-side {
      flex: 0 0 232px;
      max-width: 100%;
      display: flex;
    }
    .shell-main {
      flex: 999 1 560px;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .shell-content {
      padding: 24px 28px 40px;
      display: flex;
      flex-direction: column;
      gap: 20px;
      max-width: 1280px;
      width: 100%;
      box-sizing: border-box;
    }
  `,
})
export class ShellComponent {}
