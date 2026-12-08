import type { ApiErrorCode, Listed, Revisioned } from '@tg/shared';

export type EntityKind = 'project' | 'environment' | 'user' | 'roles' | 'workflow' | 'testCase' | 'openapiSource';

export class StoreError extends Error {
  constructor(public readonly code: ApiErrorCode, message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'StoreError';
  }
}

/** Storage for every entity in data/. FileStore today, a database later. */
export interface Store {
  list<T>(kind: EntityKind, scope?: string): Promise<Listed<T>>;
  get<T>(kind: EntityKind, id: string, scope?: string): Promise<Revisioned<T>>;
  /** baseRevision null = create (CONFLICT if it exists); otherwise must equal the current revision. */
  put<T>(kind: EntityKind, id: string, data: T, baseRevision: string | null, scope?: string): Promise<Revisioned<T>>;
  remove(kind: EntityKind, id: string, baseRevision: string, scope?: string): Promise<void>;
  /** Repo-relative path of the entity's file (for git commits and error messages). */
  pathOf(kind: EntityKind, id: string, scope?: string): string;
}
