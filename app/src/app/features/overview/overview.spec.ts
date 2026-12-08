import { render, screen } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { FIXTURES } from '@tg/shared';
import { OverviewComponent } from './overview';
import { API_CLIENT } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('OverviewComponent', () => {
  it('derives "Cần xử lý" items dynamically from status, workflows in draft, and OpenAPI changes', async () => {
    const client = new FixtureApiClient(0);
    client.status = async () => ({
      ...FIXTURES.status,
      secretKey: 'missing',
    });

    await render(OverviewComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    // Derived from status.secretKey === 'missing'
    expect(await screen.findByText(/TESTLAB_KEY/i)).toBeTruthy();
    // Derived from draft workflows in fixtures (Hủy lệnh thanh toán, Chuyển tiền theo lô)
    expect(screen.getByText('Workflow Draft: Hủy lệnh thanh toán')).toBeTruthy();
    // Derived from OpenAPI changed endpoints (payment-service: 3)
    expect(screen.getByText(/payment-service có 3 endpoint thay đổi/i)).toBeTruthy();
  });

  it('shows empty todo state when there are no issues, drafts, or OpenAPI changes', async () => {
    const client = new FixtureApiClient(0);
    client.status = async () => ({
      ...FIXTURES.status,
      secretKey: 'ok',
      gitlab: { ok: true, user: 'minhanh', hasToken: true },
      jira: { ok: true, user: 'minhanh', hasToken: true },
      ai: { available: true },
      git: { branch: 'main', pending: 0, behind: 0 },
    });
    client.listWorkflows = async () => ({
      items: FIXTURES.workflows.filter((w) => w.data.status === 'ready').map((w) => ({ ...w })),
      invalid: [],
    });
    client.listOpenApiSources = async () => ({
      services: FIXTURES.openApi.services.map((s) => ({ ...s, changed: 0 })),
      endpoints: FIXTURES.openApi.endpoints,
    });

    await render(OverviewComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    expect(await screen.findByText(/Không có việc cần xử lý/i)).toBeTruthy();
  });
});
