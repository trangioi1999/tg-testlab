import { render, screen, fireEvent } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { ApiSpecsComponent } from './api-specs';
import { API_CLIENT } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('ApiSpecsComponent', () => {
  it('renders method badges with mockup colour classes and shows breaking changes in the warn banner after pull', async () => {
    const client = new FixtureApiClient(0);
    await render(ApiSpecsComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    await screen.findAllByText('/payment-orders');

    // Method colours follow mockup: GET (method-get), POST (method-post), PUT (method-put), DELETE (method-delete)
    const getCell = screen.getAllByText('GET')[0]!;
    const postCell = screen.getAllByText('POST')[0]!;
    const putCell = screen.getAllByText('PUT')[0]!;
    const deleteCell = screen.getByText('DELETE');

    expect(getCell.classList.contains('method-get')).toBe(true);
    expect(postCell.classList.contains('method-post')).toBe(true);
    expect(putCell.classList.contains('method-put')).toBe(true);
    expect(deleteCell.classList.contains('method-delete')).toBe(true);

    // Pull from GitLab triggers breaking change warn banner
    fireEvent.click(screen.getByRole('button', { name: 'Kéo từ GitLab' }));

    await screen.findByText(/Breaking:/i);
    const warnBanner = screen.getByTestId('breaking-banner');
    expect(warnBanner.textContent).toContain('Breaking:');
    expect(warnBanner.textContent).toContain('PUT /payment-orders/{id}/approve');
  });
});
