import { render, screen, fireEvent } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { SettingsComponent } from './settings';
import { API_CLIENT } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('SettingsComponent', () => {
  it('toggles "Cho phép POST, PUT, DELETE" and saves the environment with updated allowMutations', async () => {
    const client = new FixtureApiClient(0);
    const saveEnvSpy = vi.spyOn(client, 'saveEnvironment');

    await render(SettingsComponent, {
      providers: [
        provideRouter([]),
        { provide: API_CLIENT, useValue: client },
      ],
    });

    // Wait for environments table to load (UAT has allowMutations = false in fixtures)
    await screen.findByText('UAT');
    const uatCheckbox = screen.getByLabelText(/Cho phép POST, PUT, DELETE trên UAT/i) as HTMLInputElement;
    expect(uatCheckbox.checked).toBe(false);

    fireEvent.click(uatCheckbox);

    await vi.waitFor(() => {
      expect(saveEnvSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'uat', allowMutations: true }),
        expect.any(String),
      );
    });
    expect(uatCheckbox.checked).toBe(true);
  });
});
