import { render, screen, fireEvent } from '@testing-library/angular';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { FIXTURES } from '@tg/shared';
import { TicketTestingComponent } from './ticket-testing';
import { API_CLIENT } from '../../api/api-client.token';
import { FixtureApiClient } from '../../api/fixture-api-client';

describe('TicketTestingComponent', () => {
  it('starts suggestions with selected from analysis and counts selected items on the run button', async () => {
    const client = new FixtureApiClient(0);
    client.analyzeTicket = async () => ({
      ...FIXTURES.ticket,
      suggestions: [
        ...FIXTURES.ticket.suggestions,
        {
          kind: 'workflow',
          id: 'duyet-han-muc',
          name: 'Duyệt hạn mức tín dụng',
          why: 'Ít liên quan, tắt mặc định',
          selected: false,
        },
      ],
    });

    await render(TicketTestingComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });
    const keyInput = screen.getByLabelText('Mã ticket');
    fireEvent.input(keyInput, { target: { value: 'BPA-1284' } });
    fireEvent.submit(keyInput.closest('form')!);

    const runBtn = await screen.findByRole('button', { name: 'Chạy 3 mục trên UAT' });
    expect(runBtn).toBeTruthy();

    const checkboxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(checkboxes.map((c) => c.checked)).toEqual([true, true, true, false]);

    // Toggle the 4th checkbox on
    fireEvent.click(checkboxes[3]!);
    expect(await screen.findByRole('button', { name: 'Chạy 4 mục trên UAT' })).toBeTruthy();
  });

  it('renders AI drafts with ai-panel class and only saves when clicking "Duyệt và thêm vào Test cases"', async () => {
    const client = new FixtureApiClient(0);
    const saveTcSpy = vi.spyOn(client, 'saveTestCase');

    await render(TicketTestingComponent, {
      providers: [provideRouter([]), { provide: API_CLIENT, useValue: client }],
    });
    const keyInput = screen.getByLabelText('Mã ticket');
    fireEvent.input(keyInput, { target: { value: 'BPA-1284' } });
    fireEvent.submit(keyInput.closest('form')!);

    const aiSection = await screen.findByTestId('ai-drafts-panel');
    expect(aiSection.classList.contains('ai-panel')).toBe(true);
    expect(saveTcSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Duyệt và thêm vào Test cases' }));

    await vi.waitFor(() => {
      expect(saveTcSpy).toHaveBeenCalledTimes(FIXTURES.ticket.aiDrafts.length);
    });
  });
});
