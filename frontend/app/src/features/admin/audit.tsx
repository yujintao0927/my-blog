'use client';
import { useState } from 'react';
import { query } from '@/lib/api';
import { useResource } from '@/lib/use-resource';
import { Empty, Notice, PageHeading } from '@/components/ui';
import { Pager, ResourceState } from './common';
type Audit = {id: string; action: string; targetId?: string; occurredAt: string; result: string; safeDetails?: Record<string, unknown>};
// Only reviewed metadata is displayed. A misleading safeDetails key cannot expose secrets or body text.
export function auditDetails(details?: Record<string, unknown>) {
  const allowed = ['contentId', 'mediaId', 'backupId', 'operationId', 'type', 'status', 'reasonCode', 'changedFields'];
  return Object.entries(details ?? {}).filter(([key]) => allowed.includes(key)).flatMap(([key, value]) => {
    if (key === 'changedFields') return []; // Field names can contain private dynamic keys.
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? [`${key}: ${value}`] : [];
  });
}
export function AuditPage() {
  const [page, setPage] = useState(1); const [filters, setFilters] = useState({action: '', contentId: '', from: '', to: ''}); const [applied, setApplied] = useState(filters); const [invalid, setInvalid] = useState('');
  const resource = useResource<{items: Audit[]}>(`/admin/audit-logs${query({...applied, page, pageSize: 20})}`);
  return <div className="admin-module"><PageHeading title="操作记录" /><form onSubmit={e => {e.preventDefault(); if (filters.from && filters.to && filters.from > filters.to) {setInvalid('开始时间不能晚于结束时间。'); return;} setInvalid(''); setPage(1); setApplied({...filters, from: filters.from ? `${filters.from}:00+08:00` : '', to: filters.to ? `${filters.to}:00+08:00` : ''});}}><fieldset><legend>筛选记录（北京时间）</legend><div className="row-grid">{(['action', 'contentId', 'from', 'to'] as const).map(field => <label key={field}>{{action: '操作类型', contentId: '内容 ID', from: '开始时间', to: '结束时间'}[field]}<input type={field === 'from' || field === 'to' ? 'datetime-local' : 'text'} value={filters[field]} onChange={e => setFilters({...filters, [field]: e.target.value})} /></label>)}</div><button>应用筛选</button></fieldset></form>{invalid && <Notice error={new Error(invalid)} />}<ResourceState resource={resource}>{!resource.data?.items.length && <Empty>没有符合条件的记录。</Empty>}<ol className="item-list">{resource.data?.items.map(item => <li key={item.id}><article><h2>{item.action}</h2><p><time dateTime={item.occurredAt}>{item.occurredAt}</time> · {item.result} · {item.targetId}</p>{auditDetails(item.safeDetails).map(detail => <p key={detail}>{detail}</p>)}</article></li>)}</ol><Pager page={resource.page} onChange={setPage} /></ResourceState></div>;
}
