'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import type { PageInfo } from './types';
import { normalizePublicData } from './public';
export type PublicSeed<T> = {data?: T; page?: PageInfo; error?: string; status?: number};
export function usePublicResource<T>(path: string | null, initial?: PublicSeed<T>, initialPath = path) {
  const [state, setState] = useState<{path: string | null; value: PublicSeed<T>}>({path: initialPath, value: initial || {}});
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(!initial && !!path);
  useEffect(() => {
    if (!path) {setLoading(false); return;}
    if (tick === 0 && initial && path === initialPath) {setState({path, value: initial}); setLoading(false); return;}
    const controller = new AbortController(); setLoading(true);
    api<T>(path, {signal: controller.signal}).then(value => {if (!controller.signal.aborted) setState({path, value: {...value, data: normalizePublicData(path, value.data)}});})
      .catch(error => {if (!controller.signal.aborted) setState({path, value: {error: error instanceof Error ? error.message : '内容服务暂不可用'}});})
      .finally(() => {if (!controller.signal.aborted) setLoading(false);});
    return () => controller.abort();
  }, [path, tick, initialPath]);
  const current = state.path === path ? state.value : path === initialPath && initial ? initial : {};
  return {data: current.data, page: current.page, error: current.error ? new Error(current.error) : undefined,
    loading: !!path && !current.data && !current.error && (loading || state.path !== path), reload: () => setTick(value => value + 1)};
}
