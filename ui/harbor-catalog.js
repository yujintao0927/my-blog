const harborDestinations = {
  profile: {name:'拱窗工作间', subject:'作者简介', roomId:'workshop-room'},
  projects: {name:'港口放映间', subject:'项目作品', roomId:'screen-room', type:'project'},
  articles: {name:'楼上阅览室', subject:'长文章', roomId:'reading-room', type:'article'},
  notes: {name:'河湾邮舍', subject:'短记录', roomId:'post-room', type:'note'},
  featured: {name:'本期精选', subject:'精选内容'}
};

function createHarborCatalog(protocol, request) {
  const offline=protocol==='file:';
  const sampleRows=[
    ['project','纸舟与航标','让一张折纸在海湾里留下航迹。','船头所指的方向决定下一次转弯。靠近一座灯浮标，船上的手记便可以翻到对应的那一页。'],
    ['article','拱窗里的海面','一间工作室，窗前有三个航标。','从港口的第一扇门出发，视线越过低处的窗台。远处的灯比眼前的水更早告诉旅人该往哪里去。'],
    ['note','收船时','风铃响过，纸舟在窗前绕了一个圈。','天色还亮着。收船的时候，一道尾浪慢慢追上了码头边的浮子。']
  ];
  const samples=sampleRows.map(([type,title,summary,bodyMarkdown])=>({
    id:'sample-'+type,slug:'sample-'+type,type,title,summary,bodyMarkdown,sample:true
  }));
  const pending=new Map();
  async function api(path,options={}) {
    const response=await request('/api/v1'+path,{cache:'no-store',credentials:'same-origin',...options});
    if (!response.ok) throw Object.assign(new Error('无法读取博客'),{status:response.status});
    const payload=await response.json();
    if (!payload.data || typeof payload.data!=='object') throw new Error('无效的博客数据');
    return payload;
  }
  function share(key,load) {
    const current=pending.get(key);
    if (current) return current;
    const result=load().finally(()=>{pending.delete(key);});
    pending.set(key,result);
    return result;
  }
  function sectionRows(rows) {
    if (!Array.isArray(rows)) throw new Error('缺少首页栏目配置');
    const seen=new Set();
    return rows.filter(row=>{
      if (!row || row.enabled!==true || !Object.hasOwn(harborDestinations,row.id) || row.id==='profile' || seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    }).map(({id,items})=>({id,enabled:true,items:id==='featured' ? [] : cards(items,harborDestinations[id].type)}));
  }
  function cards(rows,type) {
    if (!Array.isArray(rows)) return [];
    return rows.filter(row=>row && typeof row.id==='string' && row.id && !['.','..'].includes(row.id) &&
      ['project','article','note'].includes(row.type) && (!type || row.type===type));
  }
  async function site() {
    if (offline) return {homeSections:['projects','articles','notes','featured'].map(id=>({
      id,enabled:true,items:samples.filter(row=>row.type===harborDestinations[id].type)
    }))};
    return share('site',async()=>({homeSections:sectionRows((await api('/site')).data.homeSections)}));
  }
  async function featured() {
    if (offline) return samples.slice(0,1);
    return share('featured-projects',async()=>{
      const path='/contents?type=project&featured=true&sort=featuredOrder&pageSize=100&page=';
      const first=await api(path+'1');
      const projects=cards(first.data.items,'project');
      const total=first.page?.total ?? projects.length;
      for (let page=2;(page-1)*100<total;page++) {
        const next=await api(path+page);
        if (!next.data.items?.length) break;
        projects.push(...cards(next.data.items,'project'));
      }
      return projects;
    });
  }
  async function list(section,page=1) {
    const {type}=harborDestinations[section];
    if (offline) return {items:samples.filter(item=>!type || item.type===type),more:false};
    const query=type ? 'type='+type+'&sort=pinnedOrder' : 'featured=true&sort=featuredOrder';
    const reply=await api('/contents?'+query+'&page='+page+'&pageSize=12');
    return {items:cards(reply.data.items,type),more:page*12<(reply.page?.total ?? 0)};
  }
  async function body(card,signal,password) {
    if (offline) {
      const sample=samples.find(row=>row.id===card.id);
      if (!sample) throw new Error('没有离线内容');
      return sample;
    }
    const endpoint='/contents/'+encodeURIComponent(card.id);
    if (password!==undefined) await api(endpoint+'/unlock',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password}),signal
    });
    return (await api(endpoint+'/body',{signal})).data;
  }
  return {site,featured,list,body,offline};
}

const harborGuideCatalog=createHarborCatalog(location.protocol,(...args)=>fetch(...args));
