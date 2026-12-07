// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { once } from 'node:events';
vi.mock('next/headers', () => ({cookies: vi.fn()}));
import { proxyRequest } from './proxy';

beforeEach(() => {vi.stubEnv('API_ORIGIN', 'http://api.internal:8000'); vi.stubEnv('SITE_ORIGIN', 'https://blog.example');});
afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals();});
describe('same-origin proxy', () => {
  it('accepts configured public origin behind TLS termination and streams uploads', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({data: {id: 'm1'}})); vi.stubGlobal('fetch', fetcher);
    const request = new Request('http://next.internal/api/v1/admin/media', {method: 'POST', headers: {Origin: 'https://blog.example'}, body: 'file-data'});
    expect((await proxyRequest(request, '/api/v1/admin/media')).status).toBe(200);
    const options = fetcher.mock.calls[0][1];
    expect(options.body).toBe(request.body); expect(options.duplex).toBe('half');
    expect(new Headers(options.headers).get('X-Forwarded-Proto')).toBe('https');
  });
  it('rejects cross-site and missing-origin mutations before forwarding', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    for (const origin of [undefined, 'https://evil.example']) {
      const request = new Request('http://next.internal/api/v1/admin/session', {method: 'POST', headers: origin ? {Origin: origin} : {}});
      expect((await proxyRequest(request, '/api/v1/admin/session')).status).toBe(403);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('only forwards client IP from explicitly trusted ingress header', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, {status: 204})); vi.stubGlobal('fetch', fetcher);
    const request = new Request('http://next.internal/api/v1/contents', {headers: {'X-Forwarded-For': '203.0.113.99', 'X-Real-IP': '203.0.113.1'}});
    await proxyRequest(request, '/api/v1/contents');
    expect(new Headers(fetcher.mock.calls[0][1].headers).has('X-Forwarded-For')).toBe(false);
    vi.stubEnv('TRUSTED_CLIENT_IP_HEADER', 'x-real-ip');
    await proxyRequest(request, '/api/v1/contents');
    expect(new Headers(fetcher.mock.calls[1][1].headers).get('X-Forwarded-For')).toBe('203.0.113.1');
  });
  it('forwards cookies, byte ranges and independent Set-Cookie headers without caching', async () => {
    const headers = new Headers({'Content-Range': 'bytes 0-2/9'}); headers.append('Set-Cookie', 'one=1; HttpOnly'); headers.append('Set-Cookie', 'two=2; HttpOnly');
    const fetcher = vi.fn().mockResolvedValue(new Response('abc', {status: 206, headers})); vi.stubGlobal('fetch', fetcher);
    const result = await proxyRequest(new Request('https://blog.example/api/v1/media/x/file', {headers: {Cookie: 'one=1', Range: 'bytes=0-2'}}), '/api/v1/media/x/file');
    expect(result.status).toBe(206); expect(result.headers.getSetCookie()).toHaveLength(2);
    expect(result.headers.get('cache-control')).toContain('no-store');
    expect(new Headers(fetcher.mock.calls[0][1].headers).get('Range')).toBe('bytes=0-2');
  });
  it('reports missing backend instead of returning sample content', async () => {
    vi.stubEnv('API_ORIGIN', '');
    expect((await proxyRequest(new Request('https://blog.example/api/v1/contents'), '/api/v1/contents')).status).toBe(503);
  });
  it('forwards real gzip and brotli JSON, XML and file bodies without stale compressed content-length', async () => {
    const plain = '这是一份用于压缩代理测试的内容。'.repeat(30);
    const server = createServer((request, response) => {
      const encoding = request.url?.includes('encoding=br') ? 'br' : 'gzip';
      const compressed = encoding === 'br' ? brotliCompressSync(Buffer.from(plain)) : gzipSync(Buffer.from(plain));
      const type = request.url?.includes('rss') ? 'application/rss+xml' : request.url?.includes('file') ? 'application/octet-stream' : 'application/json';
      response.writeHead(200, {'Content-Type': type, 'Content-Encoding': encoding, 'Content-Length': compressed.length});
      response.end(compressed);
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server address');
    vi.stubEnv('API_ORIGIN', `http://127.0.0.1:${address.port}`);
    try {
      for (const encoding of ['gzip', 'br']) {
        for (const path of ['/api/v1/contents', '/api/v1/media/m_1/file', '/rss.xml', '/sitemap.xml']) {
          const result = await proxyRequest(new Request(`https://blog.example${path}?encoding=${encoding}`), path);
          expect(result.headers.has('Content-Length')).toBe(false);
          expect(result.headers.has('Content-Encoding')).toBe(false);
          expect(await result.text()).toBe(plain);
        }
      }
    } finally {server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));}
  });
  it('streams an upload to a real HTTP upstream while preserving multipart headers', async () => {
    const payload = new TextEncoder().encode('upload-test-data'.repeat(65536));
    let received = 0;
    const server = createServer(async (request, response) => {
      expect(request.headers['content-type']).toBe('multipart/form-data; boundary=test-boundary');
      expect(request.headers['x-csrf-token']).toBe('fixture-csrf');
      for await (const part of request) received += part.length;
      response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({data: {received}}));
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server address');
    vi.stubEnv('API_ORIGIN', `http://127.0.0.1:${address.port}`);
    const stream = new ReadableStream<Uint8Array>({start(controller) {
      for (let offset = 0; offset < payload.length; offset += 8192) controller.enqueue(payload.slice(offset, offset + 8192));
      controller.close();
    }});
    const init: RequestInit & {duplex: 'half'} = {method: 'POST', body: stream, duplex: 'half', headers: {
      Origin: 'https://blog.example', 'Content-Type': 'multipart/form-data; boundary=test-boundary', 'X-CSRF-Token': 'fixture-csrf',
    }};
    try {
      const result = await proxyRequest(new Request('http://next.internal/api/v1/admin/media', init), '/api/v1/admin/media');
      expect(result.status).toBe(200); expect((await result.json()).data.received).toBe(payload.length);
    } finally {server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));}
  });
  it('handles no-body status codes and HEAD without manufacturing response bodies', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    for (const [method, status] of [['GET', 204], ['GET', 304], ['HEAD', 200]] as const) {
      fetcher.mockResolvedValueOnce(new Response(null, {status, headers: {ETag: '"test"'}}));
      const result = await proxyRequest(new Request('https://blog.example/api/v1/media/m1/file', {method}), '/api/v1/media/m1/file');
      expect(result.status).toBe(status); expect(result.body).toBe(null); expect(result.headers.get('ETag')).toBe('"test"');
    }
  });
  it('returns a readable unavailable error when the upstream transport fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('connection refused')));
    const result = await proxyRequest(new Request('https://blog.example/api/v1/contents'), '/api/v1/contents');
    expect(result.status).toBe(503); expect((await result.json()).error.code).toBe('API_UNAVAILABLE');
  });
});
