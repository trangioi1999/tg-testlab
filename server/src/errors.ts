import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { HTTP_STATUS, type ApiError } from '@tg/shared';
import { ZodError } from 'zod';
import { StoreError } from './store/store.js';

export function toHttpError(err: unknown): { status: number; body: ApiError } {
  if (err instanceof StoreError) {
    const body: ApiError = { code: err.code, message: err.message };
    if (err.details !== undefined) body.details = err.details;
    return { status: HTTP_STATUS[err.code], body };
  }
  if (err instanceof ZodError) {
    return { status: 400, body: { code: 'VALIDATION', message: err.issues.map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; '), details: err.issues } };
  }
  const fe = err as FastifyError;
  if (fe.validation || (fe.statusCode && fe.statusCode >= 400 && fe.statusCode < 500)) {
    return { status: fe.statusCode ?? 400, body: { code: fe.statusCode === 404 ? 'NOT_FOUND' : 'VALIDATION', message: fe.message } };
  }
  return { status: 500, body: { code: 'INTERNAL', message: `Lỗi máy chủ TestLab: ${(err as Error).message ?? String(err)}` } };
}

export function errorHandler(err: unknown, req: FastifyRequest, reply: FastifyReply): void {
  const { status, body } = toHttpError(err);
  if (status >= 500) req.log.error(err);
  void reply.status(status).send(body);
}
