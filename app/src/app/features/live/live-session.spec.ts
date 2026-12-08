import { render, screen, fireEvent } from '@testing-library/angular';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { LiveSessionComponent } from './live-session';
import { API_CLIENT } from '../../api/api-client.token';
import { FakeEventSource, FixtureApiClient } from '../../api/fixture-api-client';

describe('LiveSessionComponent', () => {
  const routeProvider = {
    provide: ActivatedRoute,
    useValue: {
      snapshot: { paramMap: convertToParamMap({ id: 'huy-lenh-thanh-toan' }) },
      paramMap: of(convertToParamMap({ id: 'huy-lenh-thanh-toan' })),
    },
  };

  it('renders action events in order and marks fragile locators with warn styling', async () => {
    const client = new FixtureApiClient(0);
    await render(LiveSessionComponent, {
      providers: [provideRouter([]), routeProvider, { provide: API_CLIENT, useValue: client }],
    });

    const fragileLocator = await screen.findByText("locator('div.mat-row:nth-child(1) > span')");
    expect(fragileLocator.classList.contains('loc-fragile')).toBe(true);

    const stableLocator = screen.getByText("getByLabel('Mã lệnh')");
    expect(stableLocator.classList.contains('loc-fragile')).toBe(false);

    const items = Array.from(document.querySelectorAll('[data-action-locator]')).map(
      (el) => el.textContent?.trim(),
    );
    expect(items.indexOf("goto('/payment/orders')")).toBeLessThan(
      items.indexOf("getByLabel('Mã lệnh')"),
    );
    expect(items.indexOf("getByLabel('Mã lệnh')")).toBeLessThan(
      items.indexOf("locator('div.mat-row:nth-child(1) > span')"),
    );
  });

  it('sends gotoStep when clicking a step and switch when clicking the switch button', async () => {
    const client = new FixtureApiClient(0);
    const cmdSpy = vi.spyOn(client, 'liveCommand');

    await render(LiveSessionComponent, {
      providers: [provideRouter([]), routeProvider, { provide: API_CLIENT, useValue: client }],
    });

    const step3Btn = await screen.findByRole('button', { name: /3\. Xác nhận hủy/i });
    fireEvent.click(step3Btn);

    await vi.waitFor(() => {
      expect(cmdSpy).toHaveBeenCalledWith('live-huy-lenh-thanh-toan', {
        type: 'gotoStep',
        index: 2,
      });
    });

    const switchBtn = screen.getByRole('button', { name: 'Chuyển sang user của bước này' });
    fireEvent.click(switchBtn);

    await vi.waitFor(() => {
      expect(cmdSpy).toHaveBeenCalledWith('live-huy-lenh-thanh-toan', {
        type: 'switch',
        actor: 'maker',
      });
    });
  });

  it('shows an inline error with "Kết nối lại" when SSE disconnects', async () => {
    const client = new FixtureApiClient(0);
    let fakeSource: FakeEventSource | null = null;
    client.liveEvents = (sessionId: string) => {
      fakeSource = new FakeEventSource(`/api/live/${sessionId}/events`, [], 0);
      return fakeSource as unknown as EventSource;
    };

    await render(LiveSessionComponent, {
      providers: [provideRouter([]), routeProvider, { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByRole('heading', { name: /Ghi lại:/i });
    expect(fakeSource).not.toBeNull();
    fakeSource!.emitError();

    expect(await screen.findByRole('button', { name: 'Kết nối lại' })).toBeTruthy();
  });
});
