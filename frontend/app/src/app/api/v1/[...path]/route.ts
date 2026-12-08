import { proxyRequest } from '@/lib/proxy';
export const dynamic = 'force-dynamic';
async function handle(request: Request, {params}: {params: Promise<{path: string[]}>}) {
  const {path} = await params;
  if (path.some(segment => segment === '..' || segment === '.' || segment.includes('/'))) {
    return new Response(null, {status: 400});
  }
  return proxyRequest(request, `/api/v1/${path.map(encodeURIComponent).join('/')}`);
}
export {handle as GET, handle as HEAD, handle as POST, handle as PUT, handle as PATCH, handle as DELETE};
