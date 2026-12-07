'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import type { PageInfo, PublicCard } from './types';
import { normalizePublicData, publicCard } from './public';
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
export function usePublicSelection(ids: string[], initial: PublicSeed<{items: PublicCard[]}> & {ids: string[]}) {
  const key = JSON.stringify(ids); const initialKey = JSON.stringify(initial.ids);
  const [result, setResult] = useState({key: initialKey, value: initial});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!ids.length || (tick === 0 && key === initialKey)) return;
    const controller = new AbortController();
    setResult({key, value: {ids}});
    Promise.all(ids.map(id => api<PublicCard>(`/contents/${encodeURIComponent(id)}`, {signal: controller.signal})))
      .then(responses => {if (!controller.signal.aborted) setResult({key, value: {ids, data: {items: responses.map(response => publicCard(response.data))}}});})
      .catch(error => {if (!controller.signal.aborted) setResult({key, value: {ids, error: error instanceof Error ? error.message : '内容服务暂不可用'}});});
    return () => controller.abort();
  }, [key, initialKey, tick]);
  const current: PublicSeed<{items: PublicCard[]}> = !ids.length ? {data: {items: []}} : result.key === key ? result.value : key === initialKey ? initial : {};
  return {data: current.data, loading: !!ids.length && !current.data && !current.error,
    error: current.error ? new Error(current.error) : undefined, reload: () => setTick(value => value + 1)};
}
