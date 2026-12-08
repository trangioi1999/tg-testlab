import type { Revisioned } from '@tg/shared';
import type { AppDeps } from '../app.js';
import type { EntityKind } from '../store/store.js';

/** Write an entity and commit its file (plus any extra paths) locally. */
export async function saveAndCommit<T>(
  deps: AppDeps, kind: EntityKind, id: string, data: T, baseRevision: string | null, scope?: string, extraPaths: string[] = [],
): Promise<Revisioned<T>> {
  const saved = await deps.store.put(kind, id, data, baseRevision, scope);
  await deps.git.commitPaths([deps.store.pathOf(kind, id, scope), ...extraPaths], `data: update ${kind} ${scope ? `${scope}/` : ''}${id}`);
  return saved;
}
