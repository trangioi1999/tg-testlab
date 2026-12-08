import { InjectionToken, Provider } from '@angular/core';
import type { ApiClient, ApiError, ApiErrorCode, Revisioned } from '@tg/shared';
import { HttpApiClient } from './http-api-client';
import { FixtureApiClient } from './fixture-api-client';

export const API_CLIENT = new InjectionToken<ApiClient>('API_CLIENT');

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(err: ApiError) {
    super(err.message);
    this.name = 'ApiClientError';
    this.code = err.code;
    this.details = err.details;
  }
}

export class ConflictError<T = unknown> extends ApiClientError {
  override readonly details: Revisioned<T>;

  constructor(message: string, details: Revisioned<T>) {
    super({ code: 'CONFLICT', message, details });
    this.name = 'ConflictError';
    this.details = details;
  }
}

export function provideApi(mode: 'http' | 'fixture'): Provider[] {
  if (mode === 'http') {
    return [{ provide: API_CLIENT, useClass: HttpApiClient }];
  }
  return [{ provide: API_CLIENT, useFactory: () => new FixtureApiClient(300) }];
}
