import type { ApiError } from './errors.js';
import type { HttpMethod } from './schemas/openapi.js';
import type { RunNode, RunStatus, RunSummary } from './schemas/run.js';

/** Commands the UI sends to a live (recording) session. */
export type LiveCommand =
  | { type: 'switch'; actor: string }
  | { type: 'gotoStep'; index: number }
  | { type: 'record'; on: boolean }
  | { type: 'autoRunStep'; index: number }
  | { type: 'stop' };

/** Events streamed over SSE from GET /api/live/:sessionId/events. `t` is ms since session start. */
export type LiveEvent =
  | { type: 'switched'; actor: string; username: string; context?: string }
  | { type: 'action'; stepIndex: number; t: number; act: 'goto' | 'click' | 'fill' | 'select' | 'check' | 'expect'; locator: string; fragile: boolean; value?: string; label?: string }
  | { type: 'api'; stepIndex: number; method: HttpMethod; path: string; status: number }
  | { type: 'route'; stepIndex: number; path: string; remote?: string }
  | { type: 'stepSaved'; stepIndex: number; screenshot: string }
  | { type: 'error'; error: ApiError }
  | { type: 'ended' };

/** Events streamed over SSE from GET /api/runs/:id/events. A `node` event replaces the node with the same id. */
export type RunEvent =
  | { type: 'node'; node: RunNode }
  | { type: 'log'; line: string }
  | { type: 'status'; status: RunStatus }
  | { type: 'ended'; summary: RunSummary };
