// Thin wrapper over the global fetch: timeout, cancellation and HTTP error classification.
// Never logs headers or tokens; logs only method, origin + path, status and duration.

import type { ApiError } from "@tg/shared";

// Ported from task-pilot (src/sources/http.ts). UiError replaced by the shared ApiError.
export type HttpErrorKind = "auth" | "forbidden" | "notFound" | "rateLimit" | "timeout" | "network" | "parse" | "http";

export const DEFAULT_TIMEOUT_MS = 15_000;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpOptions {
  headers?: Record<string, string>;
  /** Cancels the request (e.g. when the user presses Refresh again). */
  signal?: AbortSignal;
  timeoutMs?: number;
  fetch?: FetchLike;
  log?: (message: string) => void;
}

export class HttpError extends Error {
  constructor(
    readonly kind: HttpErrorKind,
    message: string,
    readonly status?: number,
    readonly retryAfterSeconds?: number,
    /** Error text from the server body, if any (never contains our headers). */
    readonly detail?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** The request was cancelled by the caller. Not an error to show to the user. */
export class CancelledError extends Error {
  constructor() {
    super("Request cancelled");
    this.name = "CancelledError";
  }
}

export function isCancelled(error: unknown): boolean {
  return error instanceof CancelledError;
}

/** Parse Retry-After, given either as seconds or as an HTTP date. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

/** Pull a short error message out of a Jira or GitLab error body. */
export function extractErrorDetail(body: unknown): string | undefined {
  if (typeof body === "string") return body.trim().slice(0, 300) || undefined;
  if (typeof body !== "object" || body === null) return undefined;
  const b = body as Record<string, unknown>;
  const parts: string[] = [];
  if (Array.isArray(b.errorMessages)) parts.push(...b.errorMessages.filter((m): m is string => typeof m === "string"));
  if (b.errors && typeof b.errors === "object" && !Array.isArray(b.errors)) {
    parts.push(...Object.values(b.errors as Record<string, unknown>).filter((m): m is string => typeof m === "string"));
  }
  for (const key of ["message", "error_description", "error"]) {
    const v = b[key];
    if (typeof v === "string") parts.push(v);
    else if (Array.isArray(v)) parts.push(...v.filter((m): m is string => typeof m === "string"));
  }
  const text = parts.join(" ").trim();
  return text ? text.slice(0, 300) : undefined;
}

function kindForStatus(status: number): HttpErrorKind {
  if (status === 401) return "auth";
  if (status === 403) return "forbidden";
  if (status === 404) return "notFound";
  if (status === 429) return "rateLimit";
  return "http";
}

function describeUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return "(invalid url)";
  }
}

export interface JsonResponse<T> {
  data: T;
  headers: Headers;
}

/** GET a JSON resource. Throws HttpError on failure and CancelledError when `signal` aborts. */
export function getJson<T>(url: string, options: HttpOptions = {}): Promise<JsonResponse<T>> {
  return requestJson<T>("GET", url, undefined, options);
}

/** POST a JSON body and read a JSON response. Same error handling as getJson. */
export function postJson<T>(url: string, body: unknown, options: HttpOptions = {}): Promise<JsonResponse<T>> {
  return requestJson<T>("POST", url, body, options);
}

/** PUT a JSON body (or nothing) and read a JSON response. */
export function putJson<T>(url: string, body: unknown, options: HttpOptions = {}): Promise<JsonResponse<T>> {
  return requestJson<T>("PUT", url, body, options);
}

async function requestJson<T>(method: "GET" | "POST" | "PUT", url: string, body: unknown, options: HttpOptions): Promise<JsonResponse<T>> {
  const fetchImpl = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;

  // Link the caller signal and the timeout by hand (kept from task-pilot).
  const onAbort = () => controller.abort();
  if (options.signal?.aborted) throw new CancelledError();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const started = Date.now();
  const target = describeUrl(url);
  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...options.headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) {
        options.log?.(`${method} ${target} → timeout after ${timeoutMs} ms`);
        throw new HttpError("timeout", `Request timed out after ${timeoutMs} ms`);
      }
      if (options.signal?.aborted) throw new CancelledError();
      const reason = error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error);
      options.log?.(`${method} ${target} → network error: ${reason}`);
      throw new HttpError("network", reason);
    }

    options.log?.(`${method} ${target} → ${response.status} (${Date.now() - started} ms)`);

    const text = await readText(response, () => timedOut, options.signal);
    if (!response.ok) {
      let body: unknown = text;
      try {
        body = JSON.parse(text);
      } catch {
        // Not JSON; keep the text.
      }
      const kind = kindForStatus(response.status);
      throw new HttpError(
        kind,
        `HTTP ${response.status}`,
        response.status,
        kind === "rateLimit" ? parseRetryAfter(response.headers.get("retry-after")) : undefined,
        extractErrorDetail(body),
      );
    }
    // 204 No Content (e.g. a Jira transition) has no body to parse.
    if (text.trim() === "") return { data: undefined as T, headers: response.headers };
    try {
      return { data: JSON.parse(text) as T, headers: response.headers };
    } catch {
      throw new HttpError("parse", "Response is not valid JSON", response.status);
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

async function readText(response: Response, timedOut: () => boolean, signal?: AbortSignal): Promise<string> {
  try {
    return await response.text();
  } catch (error) {
    if (timedOut()) throw new HttpError("timeout", "Request timed out while reading the response");
    if (signal?.aborted) throw new CancelledError();
    throw new HttpError("network", error instanceof Error ? error.message : String(error));
  }
}

/** Turn any failure into an ApiError with a short Vietnamese message. 401 → AUTH_FAILED, everything else → UPSTREAM. */
export function toApiError(error: unknown, service: string, timeoutMs: number = DEFAULT_TIMEOUT_MS): ApiError {
  if (!(error instanceof HttpError)) {
    const message = error instanceof Error ? error.message : String(error);
    return { code: "UPSTREAM", message: `Lỗi khi gọi ${service}: ${message}` };
  }
  const detail = error.detail ? ` Chi tiết: ${error.detail}` : "";
  const up = (message: string): ApiError => ({ code: "UPSTREAM", message, details: { status: error.status } });
  switch (error.kind) {
    case "auth":
      return { code: "AUTH_FAILED", message: `${service} từ chối token (401). Token sai hoặc đã hết hạn.` };
    case "forbidden":
      return up(`${service} từ chối truy cập (403). Token thiếu quyền hoặc tài khoản không được phép.${detail}`);
    case "notFound":
      return { code: "NOT_FOUND", message: `${service} không tìm thấy tài nguyên (404). Kiểm tra base URL hoặc tên project.` };
    case "rateLimit":
      return up(`${service} đang giới hạn tần suất gọi API (429).` + (error.retryAfterSeconds !== undefined ? ` Thử lại sau ${error.retryAfterSeconds} giây.` : " Thử lại sau ít phút."));
    case "timeout":
      return up(`${service} không phản hồi sau ${Math.round(timeoutMs / 1000)} giây. Kiểm tra mạng hoặc VPN.`);
    case "network":
      return up(`Không kết nối được tới ${service} (${error.message}). Kiểm tra base URL, mạng hoặc VPN.`);
    case "parse":
      return up(`Phản hồi từ ${service} không đúng định dạng JSON.`);
    case "http":
      return up(`${service} trả về lỗi ${error.status ?? ""}.${detail}`.replace(" .", "."));
  }
}

/** GET a raw text resource (e.g. a file from the GitLab repository API). */
export async function getText(url: string, options: HttpOptions = {}): Promise<string> {
  const fetchImpl = options.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetchImpl(url, { headers: options.headers, signal: controller.signal });
    } catch (e) {
      if (controller.signal.aborted) throw new HttpError("timeout", "Request timed out");
      throw new HttpError("network", e instanceof Error ? e.message : String(e));
    }
    const text = await res.text();
    if (!res.ok) throw new HttpError(kindForStatus(res.status), `HTTP ${res.status}`, res.status, undefined, extractErrorDetail(text));
    return text;
  } finally {
    clearTimeout(timer);
  }
}
