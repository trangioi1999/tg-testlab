import { render, screen, fireEvent } from '@testing-library/angular';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { FIXTURES } from '@tg/shared';
import { WorkflowDetailComponent } from './workflow-detail';
import { API_CLIENT, ConflictError } from '../../../api/api-client.token';
import { FixtureApiClient } from '../../../api/fixture-api-client';

describe('WorkflowDetailComponent', () => {
  const routeProvider = {
    provide: ActivatedRoute,
    useValue: {
      snapshot: { paramMap: convertToParamMap({ id: 'duyet-lenh-thanh-toan' }) },
      paramMap: of(convertToParamMap({ id: 'duyet-lenh-thanh-toan' })),
    },
  };

  it('puts each step in its actor row in the actor lane grid', async () => {
    const client = new FixtureApiClient(0);
    await render(WorkflowDetailComponent, {
      providers: [provideRouter([]), routeProvider, { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByRole('heading', { name: 'Duyệt lệnh thanh toán' });

    const makerCell = document.querySelector('[data-actor-row="maker"][data-step-col="0"]');
    const checkerCell = document.querySelector('[data-actor-row="checker"][data-step-col="1"]');
    const approverCell = document.querySelector('[data-actor-row="approver"][data-step-col="2"]');
    const emptyMakerCell = document.querySelector('[data-actor-row="maker"][data-step-col="1"]');

    expect(makerCell?.textContent).toContain('Tạo lệnh thanh toán');
    expect(checkerCell?.textContent).toContain('Kiểm tra lệnh');
    expect(approverCell?.textContent).toContain('Phê duyệt');
    expect(emptyMakerCell?.textContent?.trim()).toBe('');
  });

  it('opens the conflict panel with both versions when saving throws ConflictError', async () => {
    const client = new FixtureApiClient(0);
    const original = FIXTURES.workflows[0]!;
    const remoteVersion = {
      data: { ...original.data, name: 'Duyệt lệnh thanh toán (bản Hoàng Nam)' },
      revision: 'remote-rev-409',
    };
    client.saveWorkflow = async () => {
      throw new ConflictError('Hoàng Nam vừa sửa workflow này', remoteVersion);
    };

    await render(WorkflowDetailComponent, {
      providers: [provideRouter([]), routeProvider, { provide: API_CLIENT, useValue: client }],
    });

    await screen.findByRole('heading', { name: 'Duyệt lệnh thanh toán' });

    fireEvent.click(screen.getByRole('button', { name: 'Sửa tên' }));
    const nameInput = screen.getByLabelText('Tên workflow') as HTMLInputElement;
    fireEvent.input(nameInput, { target: { value: 'Duyệt lệnh thanh toán (bản của tôi)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText(/vừa sửa workflow này/i)).toBeTruthy();
    expect(screen.getByText('Bản của bạn')).toBeTruthy();
    expect(screen.getByText('Duyệt lệnh thanh toán (bản của tôi)')).toBeTruthy();
    expect(screen.getByText('Duyệt lệnh thanh toán (bản Hoàng Nam)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Giữ bản của tôi' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lấy bản mới' })).toBeTruthy();
  });
});
