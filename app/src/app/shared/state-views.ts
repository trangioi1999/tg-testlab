import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-loading-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel sk-panel" aria-busy="true" [attr.aria-label]="label()">
      <span class="sr-only">{{ label() }}</span>
      @for (w of widths; track $index) {
        <div class="sk-row">
          <span class="sk-bar"></span>
          <span class="sk-bar" [style.width]="w"></span>
          <span class="sk-bar"></span>
        </div>
      }
    </section>
  `,
  styles: `
    .sk-panel {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .sk-row {
      display: grid;
      grid-template-columns: 90px minmax(0, 1fr) 70px;
      gap: 14px;
      align-items: center;
    }
    .sk-bar {
      height: 12px;
      border-radius: 4px;
      background: var(--side);
      display: block;
    }
  `,
})
export class LoadingSkeletonComponent {
  readonly label = input<string>('Đang tải dữ liệu');
  readonly widths = ['80%', '62%', '74%', '55%', '68%'];
}

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel empty-panel">
      <h2>{{ title() }}</h2>
      <p class="muted empty-desc">{{ description() }}</p>
      @if (actionLabel() && actionRoute()) {
        <a class="btn btn-p" [routerLink]="actionRoute()">{{ actionLabel() }}</a>
      } @else if (actionLabel()) {
        <button type="button" class="btn btn-p" (click)="action.emit()">{{ actionLabel() }}</button>
      }
    </section>
  `,
  styles: `
    .empty-panel {
      padding: 28px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-start;
    }
    .empty-desc {
      margin: 0;
      font-size: 13.5px;
    }
  `,
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly actionLabel = input<string | null>(null);
  readonly actionRoute = input<string | null>(null);
  readonly action = output<void>();
}

@Component({
  selector: 'app-error-state',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="err-panel" role="alert">
      <h2 class="err-title">{{ title() }}</h2>
      <p class="err-desc">{{ message() }}</p>
      <div class="err-actions">
        <button type="button" class="btn" (click)="retry.emit()">{{ retryLabel() }}</button>
      </div>
    </section>
  `,
  styles: `
    .err-panel {
      border: 1px solid var(--bad);
      background: var(--bad-soft);
      border-radius: 12px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-start;
    }
    .err-title {
      color: var(--bad);
    }
    .err-desc {
      margin: 0;
      font-size: 13.5px;
      color: var(--ink-2);
    }
    .err-actions {
      display: flex;
      gap: 8px;
    }
  `,
})
export class ErrorStateComponent {
  readonly title = input<string>('Không tải được dữ liệu');
  readonly message = input.required<string>();
  readonly retryLabel = input<string>('Thử lại');
  readonly retry = output<void>();
}

@Component({
  selector: 'app-ai-unavailable',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel ai-unavail">
      <span class="muted small-label">Tính năng AI không có</span>
      <h2>Chưa tìm thấy claude CLI</h2>
      <p class="muted desc">
        Ghi lại, chạy và báo cáo vẫn dùng bình thường. Làm sạch code và draft test case cần cài claude CLI trên máy này.
      </p>
      <button type="button" class="btn" (click)="recheck.emit()">Kiểm tra lại</button>
    </section>
  `,
  styles: `
    .ai-unavail {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-start;
    }
    .small-label {
      font-size: 12.5px;
    }
    .desc {
      margin: 0;
      font-size: 13.5px;
    }
  `,
})
export class AiUnavailableComponent {
  readonly recheck = output<void>();
}
