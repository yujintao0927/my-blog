// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
const cookieJar = vi.hoisted(() => ({toString: () => 'session=fixture'}));
vi.mock('next/headers', () => ({cookies: async () => cookieJar}));
import { apiOrigin, serverApi } from './server-api';
afterEach(() => {vi.unstubAllGlobals(); vi.unstubAllEnvs();});
it('only accepts an explicit origin without credentials or an embedded path', () => {
  for (const origin of ['', 'file:///tmp/api', 'https://user:password@api.test', 'https://api.test/path']) {
    vi.stubEnv('API_ORIGIN', origin); expect(apiOrigin()).toBeUndefined();
  }
  vi.stubEnv('API_ORIGIN', 'https://api.test:8443/'); expect(apiOrigin()).toBe('https://api.test:8443');
});
it('preserves locked, missing and unavailable statuses instead of conflating them', async () => {
  vi.stubEnv('API_ORIGIN', 'http://api.test');
  for (const status of [403, 404, 503]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, {status})));
    await expect(serverApi('/contents/c1/body')).rejects.toMatchObject({status});
  }
});
it('forwards the request cookie only to the configured upstream without shared caching', async () => {
  vi.stubEnv('API_ORIGIN', 'http://api.test');
  const fetcher = vi.fn().mockResolvedValue(Response.json({data: {locked: true}})); vi.stubGlobal('fetch', fetcher);
  await expect(serverApi('/contents/c1')).resolves.toEqual({data: {locked: true}});
  expect(fetcher.mock.calls[0][0]).toBe('http://api.test/api/v1/contents/c1');
  expect(fetcher.mock.calls[0][1]).toMatchObject({cache: 'no-store', redirect: 'manual', headers: {Cookie: 'session=fixture'}});
});
