import { render, screen, fireEvent } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { FIXTURES } from '@tg/shared';
import { SetupComponent } from './setup';
import { API_CLIENT } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('SetupComponent', () => {
  it('moves through 4 steps and disables Tiếp tục until the step check passes', async () => {
    const client = new FixtureApiClient(0);
    await render(SetupComponent, {
      providers: [
        provideRouter([]),
        { provide: API_CLIENT, useValue: client },
      ],
    });

    // Step 1 (index 0): GitLab và Jira
    await screen.findByRole('heading', { name: 'GitLab và Jira' });
    const nextBtn = screen.getByRole('button', { name: 'Tiếp tục' }) as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(true);

    // Run check on step 1
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra kết nối' }));
    await vi.waitFor(() => expect(nextBtn.disabled).toBe(false));

    // Advance to step 2: Repo trên máy
    fireEvent.click(nextBtn);
    await screen.findByRole('heading', { name: 'Repo trên máy' });
    expect((screen.getByRole('button', { name: 'Tiếp tục' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra kết nối' }));
    await vi.waitFor(() =>
      expect((screen.getByRole('button', { name: 'Tiếp tục' }) as HTMLButtonElement).disabled).toBe(false),
    );

    // Advance to step 3: Môi trường
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await screen.findByRole('heading', { name: 'Môi trường' });
    expect((screen.getByRole('button', { name: 'Tiếp tục' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra kết nối' }));
    await vi.waitFor(() =>
      expect((screen.getByRole('button', { name: 'Tiếp tục' }) as HTMLButtonElement).disabled).toBe(false),
    );

    // Advance to step 4: Khóa giải mã mật khẩu
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await screen.findByRole('heading', { name: 'Khóa giải mã mật khẩu' });
    expect(screen.getByRole('link', { name: 'Vào TestLab' })).toBeTruthy();
  });

  it('sends entered tokens via setToken and clears the input afterwards without re-displaying', async () => {
    const client = new FixtureApiClient(0);
    client.status = async () => ({
      ...FIXTURES.status,
      gitlab: { ok: false, hasToken: false },
      jira: { ok: false, hasToken: false },
    });
    const setTokenSpy = vi.spyOn(client, 'setToken').mockImplementation(async () => {
      client.status = async () => ({
        ...FIXTURES.status,
        gitlab: { ok: true, user: 'minhanh', hasToken: true },
        jira: { ok: true, user: 'minhanh', hasToken: true },
      });
    });

    await render(SetupComponent, {
      providers: [
        provideRouter([]),
        { provide: API_CLIENT, useValue: client },
      ],
    });

    const gitlabInput = (await screen.findByLabelText(/GitLab token/i)) as HTMLInputElement;
    const jiraInput = screen.getByLabelText(/Jira personal access token/i) as HTMLInputElement;

    fireEvent.input(gitlabInput, { target: { value: 'glpat-secret-123' } });
    fireEvent.input(jiraInput, { target: { value: 'jira-secret-456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra kết nối' }));

    await vi.waitFor(() => {
      expect(setTokenSpy).toHaveBeenCalledWith('gitlab', 'glpat-secret-123');
      expect(setTokenSpy).toHaveBeenCalledWith('jira', 'jira-secret-456');
    });

    expect(gitlabInput.value).toBe('');
    expect(jiraInput.value).toBe('');
    expect(screen.queryByDisplayValue('glpat-secret-123')).toBeNull();
    expect(screen.queryByDisplayValue('jira-secret-456')).toBeNull();
  });
});
