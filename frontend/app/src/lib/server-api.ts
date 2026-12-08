import { cookies } from 'next/headers';
import type { ApiResponse } from './types';
import { apiOrigin } from './server-config';
export { apiOrigin } from './server-config';

export class ServerApiError extends Error {
  constructor(public status: number, message: string) {super(message);}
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
