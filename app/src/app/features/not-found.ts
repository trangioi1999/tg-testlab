import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel nf-panel">
      <h1>Không tìm thấy trang</h1>
      <p class="muted">Đường dẫn bạn mở không tồn tại trong TG TestLab.</p>
      <a class="btn btn-p" routerLink="/">Về Tổng quan</a>
    </section>
  `,
  styles: `
    .nf-panel {
      padding: 28px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: flex-start;
    }
  `,
})
export class NotFoundComponent {}
