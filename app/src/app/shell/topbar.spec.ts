import { render, screen } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { FIXTURES } from '@tg/shared';
import { TopbarComponent } from './topbar';
import { API_CLIENT } from '../api/api-client.token';
import { FixtureApiClient } from '../api/fixture-api-client';

describe('TopbarComponent', () => {
  it('shows pending count from status().git.pending when > 0', async () => {
    const client = new FixtureApiClient(0);
    await render(TopbarComponent, {
      providers: [
        provideRouter([]),
        { provide: API_CLIENT, useValue: client },
      ],
    });

    expect(await screen.findByText('3 thay đổi chưa đồng bộ')).toBeTruthy();
    expect(screen.getByText('Đồng bộ')).toBeTruthy();
  });

  it('shows "Đã đồng bộ với GitLab" when status().git.pending is 0', async () => {
    const client = new FixtureApiClient(0);
    client.status = async () => ({
      ...FIXTURES.status,
      git: { ...FIXTURES.status.git, pending: 0 },
    });

    await render(TopbarComponent, {
      providers: [
        provideRouter([]),
        { provide: API_CLIENT, useValue: client },
      ],
    });

    expect(await screen.findByText('Đã đồng bộ với GitLab')).toBeTruthy();
  });
});
