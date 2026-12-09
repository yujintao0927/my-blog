const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const source=readFileSync(join(__dirname,'..','harbor-catalog.js'),'utf8');
const create=runInNewContext(source+'\ncreateHarborCatalog',{location:{protocol:'file:'}});
const response=(data,page)=>({ok:true,json:async()=>({data,page})});
const note={id:'n1',slug:'first',type:'note',title:'第一封'};

test('the guide respects configured ordering, visibility and section type boundaries',async()=>{
  const catalog=create('https:',async()=>response({homeSections:[
    {id:'notes',enabled:true,items:[note,{...note,type:'project'}]},
    {id:'articles',enabled:false,items:[note]},
    {id:'notes',enabled:true,items:[]},
    {id:'featured',enabled:true,items:[note]},
    {id:'view',enabled:true,items:[]}
  ]}));
  const {homeSections}=await catalog.site();
  assert.deepEqual(Array.from(homeSections,row=>row.id),['notes','featured']);
  assert.equal(homeSections[0].items.length,1);
  assert.equal(homeSections[1].items.length,0);
});

test('concurrent catalogue openings share site settings and can retry after a server failure',async()=>{
  let attempts=0;
  const catalog=create('https:',async path=>{
    assert.equal(path,'/api/v1/site');
    if (++attempts===1) return {ok:false,status:503};
    return response({homeSections:[{id:'notes',enabled:true,items:[note]}]});
  });
  const first=await Promise.allSettled([catalog.site(),catalog.site()]);
  assert.equal(attempts,1);
  assert.ok(first.every(result=>result.status==='rejected'));
  assert.equal((await catalog.site()).homeSections[0].items[0].id,note.id);
});

test('featured reading preserves the server order on the next page',async()=>{
  const catalog=create('https:',async path=>{
    assert.equal(path,'/api/v1/contents?featured=true&sort=featuredOrder&page=2&pageSize=12');
    return response({items:[note,{id:'p1',type:'project'}]},{total:14});
  });
  const {items,more}=await catalog.list('featured',2);
  assert.deepEqual(Array.from(items,row=>row.id),['n1','p1']);
  assert.equal(more,false);
});

test('a protected reading carries the same-origin credential only to its own content endpoint',async()=>{
  const calls=[];
  const catalog=create('https:',async (path,options)=>{
    calls.push([path,options]);
    if (calls.length===1) return {ok:false,status:403};
    return response(path.endsWith('/unlock')?{unlocked:true}:{bodyMarkdown:'正文'});
  });
  await assert.rejects(catalog.body(note),{status:403});
  assert.equal((await catalog.body(note,undefined,'example')).bodyMarkdown,'正文');
  assert.deepEqual(calls.map(([path])=>path),[
    '/api/v1/contents/n1/body','/api/v1/contents/n1/unlock','/api/v1/contents/n1/body'
  ]);
  assert.equal(calls[1][1].body,JSON.stringify({password:'example'}));
  assert.ok(calls.every(([,options])=>options.credentials==='same-origin' && options.cache==='no-store'));
});

test('catalog pagination uses envelope totals and file preview reads labeled samples without any network',async()=>{
  let path;
  const catalog=create('https:',async (url)=>{path=url;return response({items:[note]},{total:30});});
  assert.equal((await catalog.list('notes',2)).more,true);
  assert.equal(path,'/api/v1/contents?type=note&sort=pinnedOrder&page=2&pageSize=12');
  const offline=create('file:',()=>assert.fail('file preview contacted the network'));
  for (const section of ['articles','projects','notes']) {
    const {items}=await offline.list(section);
    assert.equal(items.length,1);
    assert.ok((await offline.body(items[0])).sample);
    assert.ok((await offline.body(items[0])).bodyMarkdown);
  }
});
