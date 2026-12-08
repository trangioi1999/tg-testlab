import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Workflow } from '@tg/shared';

@Component({
  selector: 'app-actor-lane',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lane-scroll">
      <div
        class="lane-grid"
        [style.gridTemplateColumns]="gridTemplateColumns()"
      >
        <div class="lane-head">Actor</div>
        @for (step of workflow().steps; track step.id; let i = $index) {
          <div class="lane-head lane-head-step">Bước {{ i + 1 }}</div>
        }

        @for (actorKey of actorKeys(); track actorKey) {
          <div class="lane-actor">
            <span class="actor-name">{{ actorKey }}</span>
            <span class="mono muted actor-user">{{ usernameFor(actorKey) }}</span>
          </div>
          @for (step of workflow().steps; track step.id; let col = $index) {
            <div
              class="lane-cell"
              [attr.data-actor-row]="actorKey"
              [attr.data-step-col]="col"
            >
              @if (step.actor === actorKey) {
                <div class="step-card">
                  <span class="step-name">{{ step.name }}</span>
                  <span class="mono step-run">{{ step.run }}</span>
                  @if (stepNote(step)) {
                    <span class="step-note">{{ stepNote(step) }}</span>
                  }
                </div>
              }
            </div>
          }
        }
      </div>
    </div>
  `,
  styles: `
    .lane-scroll {
      overflow-x: auto;
    }
    .lane-grid {
      display: grid;
      min-width: 720px;
      border: 1px solid var(--line);
      border-radius: 10px;
      overflow: hidden;
    }
    .lane-head {
      background: var(--side);
      padding: 8px 12px;
      font-size: 12.5px;
      color: var(--muted);
    }
    .lane-head-step {
      border-left: 1px solid var(--line);
    }
    .lane-actor {
      padding: 12px;
      border-top: 1px solid var(--line);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .actor-name {
      font-weight: 600;
    }
    .actor-user {
      font-size: 12px;
    }
    .lane-cell {
      padding: 10px;
      border-top: 1px solid var(--line);
      border-left: 1px solid var(--line);
      min-height: 92px;
      box-sizing: border-box;
    }
    .step-card {
      border: 1px solid var(--accent-bright);
      background: var(--tint);
      border-radius: 8px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .step-name {
      font-weight: 600;
      font-size: 13.5px;
    }
    .step-run {
      font-size: 12px;
      color: var(--ink-2);
    }
    .step-note {
      font-size: 12px;
      color: var(--muted);
    }
  `,
})
export class ActorLaneComponent {
  readonly workflow = input.required<Workflow>();
  readonly roleUsers = input<Record<string, string>>({});

  readonly actorKeys = computed(() => Object.keys(this.workflow().actors));
  readonly gridTemplateColumns = computed(
    () => `150px repeat(${Math.max(1, this.workflow().steps.length)}, minmax(220px, 1fr))`,
  );

  usernameFor(actorKey: string): string {
    const role = this.workflow().actors[actorKey]?.role ?? actorKey;
    return this.roleUsers()[role] ?? role;
  }

  stepNote(step: Workflow['steps'][number]): string {
    if (step.expect && Object.keys(step.expect).length > 0) {
      const pairs = Object.entries(step.expect)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(', ');
      return `Mong đợi ${pairs}`;
    }
    if (step.with && Object.keys(step.with).length > 0) {
      return Object.entries(step.with)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(', ');
    }
    return '';
  }
}
