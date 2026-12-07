'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { ApiResponse } from './types';

export function useResource<T>(path: string | null) {
  const [response, setResponse] = useState<{path: string; value: ApiResponse<T>}>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(Boolean(path));
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(x => x + 1), []);
  useEffect(() => {
    setResponse(undefined); setError(undefined); setLoading(Boolean(path));
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, {signal: controller.signal}).then(value => {
      if (!controller.signal.aborted) setResponse({path, value});
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason);
    }).finally(() => {if (!controller.signal.aborted) setLoading(false);});
    return () => controller.abort();
  }, [path, tick]);
  const current = response?.path === path ? response.value : undefined;
  return {data: current?.data, page: current?.page, error, loading, reload};
}
