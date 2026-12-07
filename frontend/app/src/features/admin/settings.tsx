'use client';
import { useState } from 'react';
import { useResource } from '@/lib/use-resource';
import { Notice, PageHeading } from '@/components/ui';
import { move, OrderedContent, ResourceState, RowActions, useWrite } from './common';
import { validLink } from './profile';
import type { AdminSite } from '@/lib/site-profile-contracts';
type Site = AdminSite;
export function sitePayload(site: Site) {
  return {name: site.name, description: site.description, iconMediaId: site.iconMediaId,
    shareImageMediaId: site.shareImageMediaId,
    navigation: site.navigation.map(({label, url}) => ({label, url})),
    homeSections: site.homeSections.map(({id, enabled, contentIds}) => ({id, enabled, contentIds})),
    showReadCount: site.showReadCount ?? false};
}
function SettingsForm({initial}: {initial: Site}) {
  const [site, setSite] = useState({...initial, showReadCount: initial.showReadCount ?? false}); const [invalid, setInvalid] = useState(''); const write = useWrite();
  return <form onSubmit={e => {e.preventDefault(); if (site.navigation.some(row => !validLink(row.url, true))) {setInvalid('导航地址请使用站内路径或 http/https 地址，不能包含凭据。'); return;} setInvalid(''); void write.execute('/admin/site', {method: 'PATCH', revision: site.revision, body: sitePayload(site)}, data => setSite({...data as Site, showReadCount: (data as Site).showReadCount ?? false}));}}>{write.feedback}{invalid && <Notice error={new Error(invalid)} />}<fieldset disabled={write.busy}><legend>网站展示</legend><label>网站名称<input required value={site.name} onChange={e => setSite({...site, name: e.target.value})} /></label><label>简介<textarea value={site.description} onChange={e => setSite({...site, description: e.target.value})} /></label>
    {(['iconMediaId', 'shareImageMediaId'] as const).map(field => <label key={field}>{field === 'iconMediaId' ? '网站图标媒体 ID' : '默认分享图媒体 ID'}<input value={site[field] ?? ''} onChange={e => setSite({...site, [field]: e.target.value || null})} /></label>)}<label className="check"><input type="checkbox" checked={site.showReadCount} onChange={e => setSite({...site, showReadCount: e.target.checked})} />前台展示累计阅读次数（默认关闭）</label><p>时间显示：{site.timeZone ?? 'Asia/Shanghai'}</p>
    <fieldset><legend>导航顺序</legend>{site.navigation.map((row, index) => <div className="admin-card" key={index}><label>导航 {index + 1} 名称<input required value={row.label} onChange={e => setSite({...site, navigation: site.navigation.map((r, i) => i === index ? {...r, label: e.target.value} : r)})} /></label><label>站内路径或外部链接<input required value={row.url} onChange={e => setSite({...site, navigation: site.navigation.map((r, i) => i === index ? {...r, url: e.target.value} : r)})} /></label><RowActions index={index} length={site.navigation.length} onMove={delta => setSite({...site, navigation: move(site.navigation, index, delta)})} onRemove={() => setSite({...site, navigation: site.navigation.filter((_, i) => i !== index)})} /></div>)}<button type="button" onClick={() => setSite({...site, navigation: [...site.navigation, {label: '', url: ''}]})}>添加导航</button></fieldset>
    <fieldset><legend>首页模块及顺序</legend><p>保留服务器提供的模块标识。精选顺序统一在分类与标签页维护。</p>{site.homeSections.map((row, index) => <section className="admin-card" key={row.id}><h3>{row.id}</h3><label className="check"><input type="checkbox" checked={row.enabled} onChange={e => setSite({...site, homeSections: site.homeSections.map((r, i) => i === index ? {...r, enabled: e.target.checked} : r)})} />展示模块 {row.id}</label><div className="actions"><button type="button" disabled={index === 0} onClick={() => setSite({...site, homeSections: move(site.homeSections, index, -1)})}>模块上移</button><button type="button" disabled={index === site.homeSections.length - 1} onClick={() => setSite({...site, homeSections: move(site.homeSections, index, 1)})}>模块下移</button></div>{(row.id === 'projects') && <OrderedContent type="project" label="首页项目" value={row.contentIds ?? []} onChange={contentIds => setSite({...site, homeSections: site.homeSections.map((r, i) => i === index ? {...r, contentIds} : r)})} />}</section>)}{!site.homeSections.length && <p>服务器尚未配置首页模块。</p>}</fieldset><button className="primary">保存网站设置</button></fieldset></form>;
}
export function SettingsPage() {const resource = useResource<Site>('/admin/site'); return <div className="admin-module"><PageHeading title="网站设置" /><ResourceState resource={resource}>{resource.data && <SettingsForm key={resource.data.revision} initial={resource.data} />}</ResourceState></div>;}
