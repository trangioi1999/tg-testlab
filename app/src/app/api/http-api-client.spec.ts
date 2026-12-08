import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FIXTURES } from '@tg/shared';
import { HttpApiClient } from './http-api-client';
import { ConflictError } from './api-client.token';

describe('HttpApiClient', () => {
  let client: HttpApiClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpApiClient],
    });
    client = TestBed.inject(HttpApiClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('maps a 409 response on saveWorkflow to ConflictError holding the server revision', async () => {
    const wf = FIXTURES.workflows[0]!;
    const serverVersion = {
      data: { ...wf.data, name: 'Bản mới từ server' },
      revision: 'server-rev-999',
    };

    const promise = client.saveWorkflow(wf.data, wf.revision);

    const req = httpMock.expectOne(`/api/workflows/${encodeURIComponent(wf.data.id)}`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ data: wf.data, baseRevision: wf.revision });
    req.flush(
      { code: 'CONFLICT', message: 'Workflow đã bị sửa bởi người khác', details: serverVersion },
      { status: 409, statusText: 'Conflict' },
    );

    await expect(promise).rejects.toBeInstanceOf(ConflictError);
    try {
      await promise;
    } catch (err) {
      expect(err).toBeInstanceOf(ConflictError);
      const conflict = err as ConflictError<typeof wf.data>;
      expect(conflict.details).toEqual(serverVersion);
      expect(conflict.details.revision).toBe('server-rev-999');
    }
  });
});
