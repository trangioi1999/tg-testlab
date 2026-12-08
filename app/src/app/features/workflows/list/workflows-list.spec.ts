import { render, screen, fireEvent } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { WorkflowsListComponent } from './workflows-list';
import { API_CLIENT } from '../../../api/api-client.token';
import { FixtureApiClient } from '../../../api/fixture-api-client';

describe('WorkflowsListComponent', () => {
  it('renders filter chips Tất cả / Ready / Draft with counts and filters rows', async () => {
    const client = new FixtureApiClient(0);
    await render(WorkflowsListComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    const allChip = await screen.findByRole('button', { name: 'Tất cả 6' });
    const readyChip = screen.getByRole('button', { name: 'Ready 4' });
    const draftChip = screen.getByRole('button', { name: 'Draft 2' });

    expect(allChip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Duyệt lệnh thanh toán')).toBeTruthy();
    expect(screen.getByText('Hủy lệnh thanh toán')).toBeTruthy();

    fireEvent.click(draftChip);
    expect(draftChip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('Duyệt lệnh thanh toán')).toBeNull();
    expect(screen.getByText('Hủy lệnh thanh toán')).toBeTruthy();
    expect(screen.getByText('Chuyển tiền theo lô')).toBeTruthy();

    fireEvent.click(readyChip);
    expect(readyChip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Duyệt lệnh thanh toán')).toBeTruthy();
    expect(screen.queryByText('Hủy lệnh thanh toán')).toBeNull();
  });
});
