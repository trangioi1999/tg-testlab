import { render, screen } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { TestCasesComponent } from './test-cases';
import { API_CLIENT } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('TestCasesComponent', () => {
  it('links export buttons to exportTestCasesUrl("xlsx") and exportTestCasesUrl("md")', async () => {
    const client = new FixtureApiClient(0);
    await render(TestCasesComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByRole('button', { name: 'TC-0001' });

    const mdLink = screen.getByRole('link', { name: 'Export Markdown' }) as HTMLAnchorElement;
    const xlsxLink = screen.getByRole('link', { name: 'Export Excel' }) as HTMLAnchorElement;

    expect(mdLink.getAttribute('href')).toBe('/api/test-cases/export?format=md');
    expect(xlsxLink.getAttribute('href')).toBe('/api/test-cases/export?format=xlsx');
  });
});
