export type ApiErrorCode =
  | 'NOT_FOUND' | 'CONFLICT' | 'VALIDATION'
  | 'SECRET_KEY_MISSING' | 'SECRET_KEY_INVALID'
  | 'AUTH_FAILED' | 'NO_SERVICE_AGREEMENT'
  | 'UPSTREAM' | 'AI_UNAVAILABLE' | 'INTERNAL';

/** Error body of every non-2xx response. `message` is Vietnamese and shown to the user as is. */
export interface ApiError {
  code: ApiErrorCode;
  message: string;
  details?: unknown;
}

export const HTTP_STATUS: Record<ApiErrorCode, number> = {
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION: 400,
  SECRET_KEY_MISSING: 412,
  SECRET_KEY_INVALID: 412,
  AUTH_FAILED: 401,
  NO_SERVICE_AGREEMENT: 422,
  UPSTREAM: 502,
  AI_UNAVAILABLE: 503,
  INTERNAL: 500,
};

export function isApiError(x: unknown): x is ApiError {
  return typeof x === 'object' && x !== null && 'code' in x && 'message' in x;
}
