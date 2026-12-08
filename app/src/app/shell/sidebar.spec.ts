import { render, screen } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { SidebarComponent } from './sidebar';
import { API_CLIENT } from '../api/api-client.token';
import { FixtureApiClient } from '../api/fixture-api-client';

@Component({ standalone: true, template: '' })
class DummyComponent {}

describe('SidebarComponent', () => {
  it('renders the 8 nav items in mockup order with Vietnamese labels and marks active with aria-current="page"', async () => {
    await render(SidebarComponent, {
      providers: [
        provideRouter([
          { path: '', component: DummyComponent },
          { path: 'workflows', component: DummyComponent },
          { path: 'tickets', component: DummyComponent },
          { path: 'api-specs', component: DummyComponent },
          { path: 'runs', component: DummyComponent },
          { path: 'test-cases', component: DummyComponent },
          { path: 'users', component: DummyComponent },
          { path: 'settings', component: DummyComponent },
        ]),
        { provide: API_CLIENT, useValue: new FixtureApiClient(0) },
      ],
      initialRoute: '/workflows',
    });

    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    const links = Array.from(nav.querySelectorAll('a[data-nav-item]'));
    const labels = links.map((a) => a.getAttribute('data-nav-label'));

    expect(labels).toEqual([
      'Tổng quan',
      'Workflows',
      'Test theo ticket',
      'API specs',
      'Lần chạy',
      'Test cases',
      'Test users và roles',
      'Cài đặt',
    ]);

    const activeLink = links.find((a) => a.getAttribute('data-nav-label') === 'Workflows');
    expect(activeLink?.getAttribute('aria-current')).toBe('page');
    const inactiveLink = links.find((a) => a.getAttribute('data-nav-label') === 'Tổng quan');
    expect(inactiveLink?.getAttribute('aria-current')).not.toBe('page');
  });
});
