import { render, screen, fireEvent } from '@testing-library/angular';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AiReviewComponent } from './ai-review';
import { API_CLIENT, ApiClientError } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('AiReviewComponent', () => {
  const routeProvider = {
    provide: ActivatedRoute,
    useValue: {
      snapshot: { paramMap: convertToParamMap({ id: 'huy-lenh-thanh-toan' }) },
      paramMap: of(convertToParamMap({ id: 'huy-lenh-thanh-toan' })),
    },
  };

  it('counts checked changes in approve button label and calls applyCleanup with those exact ids', async () => {
    const client = new FixtureApiClient(0);
    const applySpy = vi.spyOn(client, 'applyCleanup');

    await render(AiReviewComponent, {
      providers: [provideRouter([]), routeProvider, { provide: API_CLIENT, useValue: client }],
    });

    // Fixture has 3 changes: c1, c2, c3, all initially checked
    const approveBtn = await screen.findByRole('button', {
      name: 'Duyệt 3 thay đổi và lưu bước',
    });
    expect(approveBtn).toBeTruthy();

    // Uncheck the second change (c2)
    const checkboxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(checkboxes.length).toBe(3);
    fireEvent.click(checkboxes[1]!);

    const updatedApproveBtn = await screen.findByRole('button', {
      name: 'Duyệt 2 thay đổi và lưu bước',
    });
    fireEvent.click(updatedApproveBtn);

    await vi.waitFor(() => {
      expect(applySpy).toHaveBeenCalledWith('huy-lenh-thanh-toan', 'yeu-cau-huy', ['c1', 'c3']);
    });
  });

  it('shows "Chưa tìm thấy claude CLI" when API returns AI_UNAVAILABLE', async () => {
    const client = new FixtureApiClient(0);
    client.getCleanup = async () => {
      throw new ApiClientError({
        code: 'AI_UNAVAILABLE',
        message: 'Chưa tìm thấy claude CLI trên máy này',
      });
    };

    await render(AiReviewComponent, {
      providers: [provideRouter([]), routeProvider, { provide: API_CLIENT, useValue: client }],
    });

    expect(await screen.findByRole('heading', { name: 'Chưa tìm thấy claude CLI' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kiểm tra lại' })).toBeTruthy();
  });
});
