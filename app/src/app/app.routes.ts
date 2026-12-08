import { Routes } from '@angular/router';
import { ShellComponent } from './shell/shell';
import { PlaceholderComponent } from './features/placeholder';
import { NotFoundComponent } from './features/not-found';
import { SetupComponent } from './features/setup/setup';
import { SettingsComponent } from './features/settings/settings';
import { UsersComponent } from './features/users/users';
import { WorkflowsListComponent } from './features/workflows/list/workflows-list';
import { WorkflowDetailComponent } from './features/workflows/detail/workflow-detail';
import { LiveSessionComponent } from './features/live/live-session';
import { AiReviewComponent } from './features/review/ai-review';
import { ApiSpecsComponent } from './features/api-specs/api-specs';
import { TicketTestingComponent } from './features/tickets/ticket-testing';

export const routes: Routes = [
  { path: 'setup', component: SetupComponent },
  {
    path: '',
    component: ShellComponent,
    children: [
      { path: '', pathMatch: 'full', component: PlaceholderComponent, data: { title: 'Tổng quan' } },
      { path: 'workflows', component: WorkflowsListComponent },
      { path: 'workflows/:id', component: WorkflowDetailComponent },
      { path: 'workflows/:id/live', component: LiveSessionComponent },
      { path: 'workflows/:id/review', component: AiReviewComponent },
      { path: 'tickets', component: TicketTestingComponent },
      { path: 'api-specs', component: ApiSpecsComponent },
      { path: 'runs', component: PlaceholderComponent, data: { title: 'Lần chạy' } },
      { path: 'runs/:id', component: PlaceholderComponent, data: { title: 'Chi tiết lần chạy' } },
      { path: 'test-cases', component: PlaceholderComponent, data: { title: 'Test cases' } },
      { path: 'users', component: UsersComponent },
      { path: 'settings', component: SettingsComponent },
      { path: '**', component: NotFoundComponent },
    ],
  },
];
