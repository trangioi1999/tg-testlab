import { render, screen, fireEvent } from '@testing-library/angular';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { RunDetailComponent } from './run-detail';
import { API_CLIENT } from '../../api/api-client.token';
import { FakeEventSource, FixtureApiClient } from '../../api/fixture-api-client';

describe('RunDetailComponent', () => {
  it('renders tree with text status pills, indents children, and switches detail tabs', async () => {
    const client = new FixtureApiClient(0);
    await render(RunDetailComponent, {
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'RUN-1041' }) },
            paramMap: of(convertToParamMap({ id: 'RUN-1041' })),
          },
        },
        { provide: API_CLIENT, useValue: client },
      ],
    });

    await screen.findByRole('heading', { name: /RUN-1041/i });

    // Tree nodes have text status pills and child indentation
    const rootNode = document.querySelector('[data-node-id="wf-duyet"]') as HTMLElement;
    const childNode = document.querySelector('[data-node-id="wf-duyet/phe-duyet"]') as HTMLElement;
    expect(rootNode).toBeTruthy();
    expect(childNode).toBeTruthy();
    expect(rootNode.getAttribute('data-depth')).toBe('0');
    expect(childNode.getAttribute('data-depth')).toBe('1');
    expect(childNode.textContent).toContain('Lỗi');

    // Select failed step node
    fireEvent.click(childNode);
    expect(await screen.findByText(/thiếu trường approvalNote/i)).toBeTruthy();

    // Switch tabs: Ảnh và video, Trace, API trong bước, Lỗi
    fireEvent.click(screen.getByRole('tab', { name: 'Ảnh và video' }));
    expect(await screen.findByText(/wf-duyet\/phe-duyet\.png/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Trace' }));
    expect(await screen.findByText(/Playwright Trace Viewer/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'API trong bước' }));
    expect(await screen.findByRole('table')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Lỗi' }));
    expect(await screen.findByText(/thiếu trường approvalNote/i)).toBeTruthy();
  });

  it('updates a running run live from runEvents', async () => {
    const client = new FixtureApiClient(0);
    let fakeSource: FakeEventSource | null = null;
    client.runEvents = (id: string) => {
      fakeSource = new FakeEventSource(`/api/runs/${id}/events`, [], 0);
      return fakeSource as unknown as EventSource;
    };

    await render(RunDetailComponent, {
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'RUN-1042' }) },
            paramMap: of(convertToParamMap({ id: 'RUN-1042' })),
          },
        },
        { provide: API_CLIENT, useValue: client },
      ],
    });

    await screen.findByRole('heading', { name: /RUN-1042/i });
    expect(fakeSource).not.toBeNull();

    fakeSource!.emitMessage({
      type: 'node',
      node: {
        id: 'live-step-1',
        label: 'Bước mới từ SSE',
        kind: 'step',
        status: 'passed',
        durationMs: 2500,
        artifacts: {},
        children: [],
      },
    });

    const matches = await screen.findAllByText('Bước mới từ SSE');
    expect(matches.length).toBeGreaterThan(0);
  });
});
