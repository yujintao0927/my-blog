import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, query, setCsrfToken } from './api';

afterEach(() => {vi.unstubAllGlobals(); setCsrfToken();});
describe('API transport', () => {
  it('encodes repeated tag filters and omits unset values', () => {
    expect(query({q: '', tagIds: ['a', 'b'], page: 2, type: undefined})).toBe('?tagIds=a&tagIds=b&page=2');
  });
  it('sends cookies, revision and CSRF without persisting credentials', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({data: {revision: 'r2'}}));
    vi.stubGlobal('fetch', fetcher); setCsrfToken('csrf');
    await api('/admin/contents/1', {method: 'PATCH', revision: 'r1', body: {workingCopy: {title: '改稿'}}});
    const options = fetcher.mock.calls[0][1] as RequestInit;
    const headers = new Headers(options.headers);
    expect(options.credentials).toBe('same-origin'); expect(options.cache).toBe('no-store');
    expect(headers.get('If-Match')).toBe('"r1"'); expect(headers.get('X-CSRF-Token')).toBe('csrf');
  });
  it('obtains CSRF before logout even without an in-memory token', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({data: {csrfToken: 'loaded'}}))
      .mockResolvedValueOnce(new Response(null, {status: 204}));
    vi.stubGlobal('fetch', fetcher);
    await api('/admin/session', {method: 'DELETE'});
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['/api/v1/admin/session', '/api/v1/admin/session']);
    expect(new Headers(fetcher.mock.calls[1][1].headers).get('X-CSRF-Token')).toBe('loaded');
  });
  it('keeps conflict and rate-limit information and never retries writes', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({error: {code: 'VERSION_CONFLICT', message: '冲突'}}, {status: 409}));
    vi.stubGlobal('fetch', fetcher); setCsrfToken('csrf');
    await expect(api('/admin/contents/1', {method: 'PATCH', body: {}})).rejects.toMatchObject({status: 409, code: 'VERSION_CONFLICT'});
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockResolvedValue(Response.json({error: {code: 'RATE_LIMITED', message: '稍后重试'}}, {status: 429, headers: {'Retry-After': '30'}}));
    await expect(api('/contents/1/unlock', {method: 'POST', body: {password: 'secret'}})).rejects.toMatchObject({retryAfter: '30'});
  });
  it('rejects invalid success envelopes and absolute destinations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({items: []})));
    await expect(api('/contents')).rejects.toBeInstanceOf(ApiError);
    await expect(api('//evil.test')).rejects.toThrow('relative');
  });
  it('does not announce initial unauthenticated session as expiration', async () => {
    const handler = vi.fn(); window.addEventListener('blog:session-expired', handler);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({error: {code: 'ADMIN_REQUIRED', message: '需要登录'}}, {status: 401})));
    await expect(api('/admin/session')).rejects.toMatchObject({status: 401}); expect(handler).not.toHaveBeenCalled();
    await expect(api('/admin/contents')).rejects.toMatchObject({status: 401}); expect(handler).toHaveBeenCalledOnce();
    window.removeEventListener('blog:session-expired', handler);
  });
  it('announces expired authentication when a write cannot bootstrap CSRF', async () => {
    const handler = vi.fn(); window.addEventListener('blog:session-expired', handler);
    const fetcher = vi.fn().mockResolvedValue(Response.json({error: {code: 'SESSION_EXPIRED', message: '请重新登录'}}, {status: 401}));
    vi.stubGlobal('fetch', fetcher);
    try {
      await expect(api('/admin/contents/c1', {method: 'PATCH', body: {workingCopy: {}}})).rejects.toMatchObject({status: 401});
      expect(fetcher).toHaveBeenCalledOnce(); expect(handler).toHaveBeenCalledOnce();
    } finally {window.removeEventListener('blog:session-expired', handler);}
  });
  it('forwards an explicit idempotency key and parses successful no-content responses', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, {status: 204}));
    vi.stubGlobal('fetch', fetcher); setCsrfToken('csrf');
    expect(await api('/admin/contents/c1', {method: 'DELETE', revision: 'r1', idempotencyKey: 'operation-1'})).toEqual({data: undefined});
    expect(new Headers(fetcher.mock.calls[0][1].headers).get('Idempotency-Key')).toBe('operation-1');
  });
});
