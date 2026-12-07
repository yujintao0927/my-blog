'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { ApiResponse } from './types';

export function useResource<T>(path: string | null) {
  const [state, setState] = useState<{path: string | null; response?: ApiResponse<T>; error?: unknown; loading: boolean}>();
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(x => x + 1), []);
  useEffect(() => {
    setState({path, loading: Boolean(path)});
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, {signal: controller.signal}).then(value => {
      if (!controller.signal.aborted) setState({path, response: value, loading: false});
    }).catch(reason => {
      if (!controller.signal.aborted) setState({path, error: reason, loading: false});
    });
    return () => controller.abort();
  }, [path, tick]);
  const current = state?.path === path ? state : undefined;
  return {data: current?.response?.data, page: current?.response?.page,
    error: current?.error, loading: Boolean(path) && (!current || current.loading), reload};
}
