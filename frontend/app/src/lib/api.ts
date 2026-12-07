'use client';

import type { ApiResponse, Session } from './types';

let csrfToken: string | undefined;
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string,
    public fields: Record<string, unknown> = {}, public retryAfter?: string) {
    super(message); this.name = 'ApiError';
  }
}
export function setCsrfToken(value?: string) { csrfToken = value; }
function expireSession() {
  csrfToken = undefined;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('blog:session-expired'));
}
export function query(params: Record<string, string | number | boolean | string[] | undefined | null>) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) value.forEach(item => result.append(key, item));
    else result.set(key, String(value));
  }
  return result.size ? `?${result}` : '';
}
export type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown; revision?: string; idempotencyKey?: string;
};
export async function api<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('API path must be relative');
  const {body, revision, idempotencyKey, ...init} = options;
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  const writing = !['GET', 'HEAD'].includes(method);
  if (writing && path.startsWith('/admin/') && !(path === '/admin/session' && method === 'POST') && !csrfToken) {
    try {
      const session = await api<Session>('/admin/session');
      csrfToken = session.data.csrfToken;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expireSession();
      throw error;
    }
  }
  if (writing && csrfToken) headers.set('X-CSRF-Token', csrfToken);
  if (revision) headers.set('If-Match', `"${revision}"`);
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');
  const response = await fetch(`/api/v1${path}`, {...init, method, headers,
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
    credentials: 'same-origin', cache: 'no-store'});
  if (response.status === 204) return {data: undefined as T};
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path.startsWith('/admin/') && (path !== '/admin/session' || method === 'DELETE')) expireSession();
    throw new ApiError(response.status, json?.error?.code ?? 'REQUEST_FAILED',
      json?.error?.message ?? '请求未完成，请稍后重试', json?.error?.fields ?? {},
      response.headers.get('Retry-After') ?? undefined);
  }
  if (!json || !('data' in json)) throw new ApiError(502, 'INVALID_RESPONSE', '服务响应格式不正确');
  if (path === '/admin/session' && method !== 'DELETE') csrfToken = json.data.csrfToken;
  return json as ApiResponse<T>;
}
export function errorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 429) return `尝试过于频繁，请稍后重试${error.retryAfter ? `（等待 ${error.retryAfter}）` : ''}`;
  return error instanceof Error ? error.message : '请求未完成，请重试';
}
