import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, AUTH_EXPIRED_EVENT, authEvents, request } from './api-client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('request', () => {
  it('parses a successful JSON response and sends auth and body headers', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'task-1' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    await expect(request('/tasks', {
      method: 'POST',
      body: { title: 'Primera tarea' },
      token: 'token-123',
    })).resolves.toEqual({ id: 'task-1' });

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/tasks', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ title: 'Primera tarea' }),
      headers: expect.objectContaining({
        Authorization: 'Bearer token-123',
        'Content-Type': 'application/json',
      }),
    }));
  });

  it('maps the API error envelope to ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      statusCode: 409,
      code: 'INVALID_TRANSITION',
      message: 'Invalid transition',
      details: { from: 'completed', to: 'pending' },
    }, 409)));

    const promise = request('/tasks/task-1/status', { method: 'PATCH', body: { status: 'pending' } });
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({
      status: 409,
      code: 'INVALID_TRANSITION',
      message: 'Invalid transition',
      details: { from: 'completed', to: 'pending' },
    });
  });

  it('emits auth-expired on a 401 response', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      code: 'UNAUTHORIZED',
      message: 'Expired token',
    }, 401)));
    const listener = vi.fn();
    authEvents.addEventListener(AUTH_EXPIRED_EVENT, listener);

    try {
      await expect(request('/tasks')).rejects.toMatchObject({ status: 401 });
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      authEvents.removeEventListener(AUTH_EXPIRED_EVENT, listener);
    }
  });

  it('maps network failures to NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')));

    await expect(request('/tasks')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });

  it('maps invalid JSON to NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('not-json')));

    await expect(request('/tasks')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('returns undefined for a 204 response', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 })));

    await expect(request('/tasks/task-1', { method: 'DELETE' })).resolves.toBeUndefined();
  });
});
