import type { ApiErrorCode } from './types';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');
const DEFAULT_TIMEOUT_MS = 15_000;

export const AUTH_EXPIRED_EVENT = 'auth-expired';
export const authEvents = new EventTarget();

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface ErrorEnvelope {
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

export function notifyAuthExpired(): void {
  authEvents.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
}

function fallbackCode(status: number): ApiErrorCode {
  if (status === 400) return 'VALIDATION_ERROR';
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 503) return 'WORKER_UNAVAILABLE';
  return 'INTERNAL_ERROR';
}

function parseResponse(text: string, status: number): unknown {
  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(status, 'NETWORK_ERROR', 'La respuesta del servidor no es JSON válido.');
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timedOut = false;

  const abort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abort();
  options.signal?.addEventListener('abort', abort, { once: true });

  const timeout = timeoutMs > 0
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : undefined;

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method ?? 'GET',
        headers: {
          Accept: 'application/json',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (error) {
      const message = timedOut
        ? 'La solicitud superó el tiempo de espera.'
        : options.signal?.aborted
          ? 'La solicitud fue cancelada.'
          : 'No se pudo conectar con el servidor.';
      throw new ApiError(0, 'NETWORK_ERROR', message, error);
    }

    if (response.status === 401) notifyAuthExpired();
    if (response.status === 204) return undefined as T;

    const payload = parseResponse(await response.text(), response.status);
    if (!response.ok) {
      const envelope = (payload ?? {}) as ErrorEnvelope;
      throw new ApiError(
        response.status,
        typeof envelope.code === 'string'
          ? (envelope.code as ApiErrorCode)
          : fallbackCode(response.status),
        typeof envelope.message === 'string'
          ? envelope.message
          : `La solicitud falló con estado ${response.status}.`,
        envelope.details,
      );
    }

    return payload as T;
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}
