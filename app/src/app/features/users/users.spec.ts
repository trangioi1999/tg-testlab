import { render, screen, fireEvent } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { UsersComponent } from './users';
import { API_CLIENT } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('UsersComponent', () => {
  it('always displays •••••• in the password column', async () => {
    const client = new FixtureApiClient(0);
    await render(UsersComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByText('maker01');
    const maskedCells = screen.getAllByText('••••••');
    expect(maskedCells.length).toBe(7);
  });

  it('updates each row from checkUser when clicking "Kiểm tra đăng nhập tất cả"', async () => {
    const client = new FixtureApiClient(0);
    const checkSpy = vi.spyOn(client, 'checkUser');

    await render(UsersComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByText('approver02');
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra đăng nhập tất cả' }));

    await vi.waitFor(() => expect(checkSpy).toHaveBeenCalledTimes(7));
    expect(await screen.findByText('Tài khoản bị khóa')).toBeTruthy();
    expect(await screen.findByText('Thiếu SA Công ty ABC')).toBeTruthy();
  });

  it('highlights a cell in the roles matrix whose user health is not ok', async () => {
    const client = new FixtureApiClient(0);

    await render(UsersComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByText('sales01');
    // Check health first so sales01 becomes 'no_sa'
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra đăng nhập tất cả' }));
    await screen.findByText('Thiếu SA Công ty ABC');

    // Switch to Roles tab
    fireEvent.click(screen.getByRole('tab', { name: 'Roles theo môi trường' }));

    const salesUatSelect = await screen.findByLabelText('User UAT cho sales');
    expect(salesUatSelect.getAttribute('data-unhealthy')).toBe('true');

    const makerUatSelect = screen.getByLabelText('User UAT cho maker');
    expect(makerUatSelect.getAttribute('data-unhealthy')).toBeNull();
  });

  it('shows import preview rows with ok/duplicate/error pills and commit button "Thêm N user hợp lệ"', async () => {
    const client = new FixtureApiClient(0);
    const commitSpy = vi.spyOn(client, 'commitUserImport');

    await render(UsersComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByText('maker01');
    fireEvent.click(screen.getByRole('tab', { name: 'Import' }));

    const fileInput = screen.getByLabelText(/Chọn file CSV hoặc Excel/i) as HTMLInputElement;
    const file = new File(['username,role\nmaker03,maker'], 'users-uat.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText('maker03')).toBeTruthy();
    expect(screen.getAllByText('Hợp lệ').length).toBe(2);
    expect(screen.getByText('Trùng, sẽ bỏ qua')).toBeTruthy();
    expect(screen.getByText('Username có khoảng trắng')).toBeTruthy();
    expect(screen.getByText('Role quan-ly chưa có')).toBeTruthy();

    const commitBtn = screen.getByRole('button', { name: 'Thêm 2 user hợp lệ' });
    fireEvent.click(commitBtn);

    await vi.waitFor(() => {
      expect(commitSpy).toHaveBeenCalledWith('uat', 'preview-fixture');
    });
  });
});
