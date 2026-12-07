import { apiOrigin } from './server-api';
import { isIP } from 'node:net';

const failure = (status: number, code: string, message: string) => Response.json({error: {code, message}}, {
  status, headers: {'Cache-Control': 'no-store'},
});
export async function proxyRequest(request: Request, pathname: string) {
  const origin = apiOrigin();
  if (!origin) return failure(503, 'API_UNAVAILABLE', '内容服务暂不可用');
  const inbound = new URL(request.url);
  let publicOrigin: string | undefined;
  try { publicOrigin = process.env.SITE_ORIGIN ? new URL(process.env.SITE_ORIGIN).origin : undefined; } catch { /* Fail closed below. */ }
  if (!publicOrigin && process.env.NODE_ENV !== 'production') publicOrigin = inbound.origin;
  const writing = !['GET', 'HEAD'].includes(request.method);
  // A cookie-authenticated reverse proxy must not turn cross-site writes into same-origin writes.
  const sourceOrigin = request.headers.get('origin');
  if (writing && !publicOrigin) return failure(503, 'SITE_ORIGIN_REQUIRED', '站点地址尚未配置');
  if (writing && (sourceOrigin !== publicOrigin || request.headers.get('sec-fetch-site') === 'cross-site')) {
    return failure(403, 'CSRF_FAILED', '请从本站页面重新发起操作');
  }
  if (!pathname.startsWith('/') || /[\\\u0000-\u001f]/.test(pathname)) return failure(400, 'INVALID_REQUEST', '地址不正确');
  const destination = new URL(`${pathname}${inbound.search}`, origin);
  if (destination.origin !== origin) return failure(400, 'INVALID_REQUEST', '地址不正确');
  const headers = new Headers();
  for (const name of ['accept', 'content-type', 'cookie', 'x-csrf-token', 'if-match', 'idempotency-key', 'range', 'if-range']) {
    const value = request.headers.get(name); if (value) headers.set(name, value);
  }
  if (sourceOrigin) headers.set('Origin', sourceOrigin);
  const external = new URL(publicOrigin ?? inbound.origin);
  headers.set('X-Forwarded-Host', external.host);
  headers.set('X-Forwarded-Proto', external.protocol.slice(0, -1));
  // Enable only behind an ingress that overwrites this header and blocks direct access to Next.
  const clientIpHeader = process.env.TRUSTED_CLIENT_IP_HEADER;
  const clientIp = clientIpHeader ? request.headers.get(clientIpHeader)?.trim() : undefined;
  if (clientIp && isIP(clientIp)) headers.set('X-Forwarded-For', clientIp);
  let upstream: Response;
  try {
    const init: RequestInit & {duplex?: 'half'} = {method: request.method, headers, cache: 'no-store', redirect: 'manual',
      body: writing ? request.body : undefined, signal: AbortSignal.timeout(60000)};
    if (writing && request.body) init.duplex = 'half';
    upstream = await fetch(destination, init);
  } catch {return failure(503, 'API_UNAVAILABLE', '内容服务暂不可用，请稍后重试');}
  const output = new Headers({'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'});
  // fetch transparently decodes compressed bodies; an upstream compressed length is no longer valid.
  for (const name of ['content-type', 'content-disposition', 'content-range', 'accept-ranges', 'retry-after', 'etag']) {
    const value = upstream.headers.get(name); if (value) output.set(name, value);
  }
  for (const cookie of upstream.headers.getSetCookie()) output.append('Set-Cookie', cookie);
  const location = upstream.headers.get('location');
  if (location) {
    const target = new URL(location, destination);
    if (target.origin !== origin) return failure(502, 'INVALID_REDIRECT', '服务重定向地址不正确');
    output.set('Location', `${target.pathname}${target.search}`);
  }
  return new Response(request.method === 'HEAD' || [204, 304].includes(upstream.status) ? null : upstream.body, {
    status: upstream.status, headers: output,
  });
}
