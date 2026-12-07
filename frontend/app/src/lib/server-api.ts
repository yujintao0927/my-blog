import { cookies } from 'next/headers';
import type { ApiResponse } from './types';

export class ServerApiError extends Error {
  constructor(public status: number, message: string) {super(message);}
}
export function apiOrigin(): string | undefined {
  const value = process.env.API_ORIGIN;
  if (!value) return;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      (url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) return;
    return url.origin;
  } catch { return; }
}
export async function serverApi<T>(path: string): Promise<ApiResponse<T>> {
  const origin = apiOrigin();
  if (!origin) throw new ServerApiError(503, '内容服务暂不可用');
  const jar = await cookies();
  let response: Response;
  try {
    response = await fetch(`${origin}/api/v1${path}`, {cache: 'no-store', redirect: 'manual',
      headers: {Accept: 'application/json', Cookie: jar.toString()}, signal: AbortSignal.timeout(15000)});
  } catch {throw new ServerApiError(503, '内容服务暂不可用');}
  if (!response.ok) throw new ServerApiError(response.status, response.status === 404 ? '未找到内容' : '内容服务暂不可用');
  const json = await response.json().catch(() => null);
  if (!json || !('data' in json)) throw new ServerApiError(502, '内容服务响应不正确');
  return json as ApiResponse<T>;
}
