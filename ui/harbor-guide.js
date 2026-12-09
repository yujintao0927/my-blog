let drawHarborChart;

(() => {
  const book=document.querySelector('#street-book');
  const catalog=harborGuideCatalog;
  let pageVersion=0;
  let reading;
  let inReader=false;

  function add(parent,tag,text,cls) {
    const node=document.createElement(tag);
    if (text) node.textContent=text;
    if (cls) node.className=cls;
    parent.append(node);
    return node;
  }
  function button(parent,label,click,cls) {
    const node=add(parent,'button',label,cls);
    node.type='button';
    node.addEventListener('click',click);
    return node;
  }
  function status(parent,text) {
    const node=add(parent,'p',text,'guide-status');
    node.setAttribute('role','status');
    return node;
  }

  const frame=add(book,'div','','guide-layout');
  const chart=add(frame,'section','','guide-chart');
  const map=document.querySelector('#street-map');
  drawHarborChart=createIslandChart(chart,map,walkTo);
  const panel=add(frame,'section','','guide-panel');
  book.append(book.querySelector('.music-credits'));
  panel.tabIndex=-1;
  panel.setAttribute('aria-label','港口目录');
  document.querySelector('#book-title').textContent='群岛领航图';
  function reset(reader,focus) {
    reading?.abort();
    reading=null;
    inReader=reader;
    book.classList.toggle('guide-reading',reader);
    panel.replaceChildren();
    panel.scrollTop=0;
    book.scrollTop=0;
    if (focus) panel.focus({preventScroll:true});
    return ++pageVersion;
  }
  function walkTo(roomId) {
    window.dispatchEvent(new CustomEvent('harbor-walk-to',{detail:{roomId}}));
  }
  function formatDate(value) {
    if (!value) return '';
    const date=new Date(value);
    return Number.isNaN(date.valueOf()) ? '' : date.toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'});
  }
  function title(card) {
    if (typeof card.title==='string' && card.title.trim()) return card.title;
    return card.type==='note' ? (formatDate(card.publishedAt)||'未命名')+'的短记录' : card.type==='project'?'未命名项目':'未命名文章';
  }
  function cardRow(parent,card,section,back) {
    const node=button(parent,'',()=>openCard(section,card,back),'guide-content');
    add(node,'strong',title(card));
    if (card.summary) add(node,'span',card.summary);
    const date=formatDate(card.publishedAt);
    if (date || card.locked) add(node,'small',[date,card.locked?'需密码':''].filter(Boolean).join(' · '));
  }
  function row(parent,id,items=[]) {
    const place=harborDestinations[id];
    const stop=add(parent,'div','','guide-stop');
    const open=button(stop,'',()=>id==='profile'?profile():sectionPage(id,1),'guide-stop-name');
    add(open,'strong',place.subject);
    if (items.length) {
      const picks=add(stop,'div','','guide-picks');
      for (const card of items) cardRow(picks,card,id,overview);
    }
    return stop;
  }

  async function overview(focus=true) {
    const version=reset(false,focus);
    const heading=add(panel,'h2','博客目录');
    if (catalog.offline) add(heading,'small','离线示例');
    const stops=add(panel,'nav','','guide-stops');
    stops.setAttribute('aria-label','博客栏目');
    row(stops,'profile');
    const loading=status(panel,'正在读取港口目录…');
    try {
      const {homeSections}=await catalog.site();
      if (version!==pageVersion) return;
      loading.remove();
      for (const section of homeSections) {
        row(stops,section.id,section.id==='featured' ? [] : section.items);
      }
      if (!homeSections.length) status(stops,'暂未启用首页内容栏目。');
    } catch {
      if (version!==pageVersion) return;
      loading.textContent='博客目录暂时无法连接。';
      button(panel,'重新读取',()=>overview(),'guide-back');
      for (const id of ['projects','articles','notes']) row(stops,id);
    }
  }
  function leaf(back,heading,caption) {
    const version=reset(true,true);
    button(panel,'‹  '+(back===overview?'群岛领航图':'返回目录'),back,'guide-back');
    add(panel,'h2',heading);
    if (caption) add(panel,'p',caption,'guide-caption');
    return version;
  }
  function problem(message,retry) {
    status(panel,message);
    button(panel,'重试',retry,'guide-back');
  }
  async function profile() {
    const version=leaf(overview,'作者简介',catalog.offline?'离线示例':'');
    const loading=status(panel,'正在读取作者资料…');
    reading=new AbortController();
    try {
      const data=await readWorkshopProfile(location.protocol,fetch,reading.signal);
      if (version!==pageVersion) return;
      loading.remove();
      if (data.nickname) add(panel,'h3',data.nickname);
      if (data.bio) add(panel,'p',data.bio);
      if (data.location) add(panel,'p',data.location,'guide-caption');
      for (const experience of data.experiences) {
        const line=add(panel,'p','', 'guide-entry');
        add(line,'strong',experience.organization);
        add(line,'small',[experience.type,experience.period].filter(Boolean).join(' · '));
        if (experience.description) add(line,'span',experience.description);
      }
      for (const item of [...data.contacts,...data.socialLinks]) {
        const entry=add(panel,'p','','guide-entry');
        add(entry,'small',item.label);
        const value=add(entry,item.href?'a':'span',item.value.replace(/^(mailto:|tel:)/,''));
        if (item.href) value.href=item.href;
      }
      if (data.resume) add(panel,'a','下载简历').href=data.resume;
      if (!data.nickname && !data.bio && !data.location && !data.experiences.length && !data.contacts.length && !data.socialLinks.length && !data.resume) status(panel,'作者暂未公开资料。');

    } catch {
      if (version!==pageVersion) return;
      loading.remove();
      problem('作者资料暂时无法读取。',profile);
    }
  }
  async function sectionPage(id,page) {
    const place=harborDestinations[id];
    const version=leaf(overview,place.subject,catalog.offline?'离线示例':'');
    const loading=status(panel,'正在读取目录…');
    try {
      const {items,more}=await catalog.list(id,page);
      if (version!==pageVersion) return;
      loading.remove();
      if (!items.length) status(panel,'这里暂时没有公开内容。');
      for (const card of items) cardRow(panel,card,id,()=>sectionPage(id,page));
      if (page>1 || more) {
        const pager=add(panel,'nav','','guide-pager');
        if (page>1) button(pager,'上一页',()=>sectionPage(id,page-1));
        add(pager,'span','第 '+page+' 页');
        if (more) button(pager,'下一页',()=>sectionPage(id,page+1));
      }
    } catch {
      if (version!==pageVersion) return;
      loading.remove();
      problem('暂时无法读取这个栏目。',()=>sectionPage(id,page));
    }
  }

  function urlFor(value,id) {
    if (typeof value!=='string') return '';
    if (/^media:[\w-]+$/.test(value)) return '/api/v1/media/'+value.slice(6)+'/file?contentId='+encodeURIComponent(id);
    try {
      const url=new URL(value,'https://guide.invalid');
      if (!['https:','http:'].includes(url.protocol) || url.username || url.password) return '';
      if (/^https?:\/\//i.test(value)) return url.href;
      return /^\/(?!\/)/.test(value) && url.origin==='https://guide.invalid' ? url.pathname+url.search+url.hash : '';
    } catch {return '';}
  }
  function externalLink(parent,label,url) {
    const link=add(parent,'a',label);
    link.href=url;link.target='_blank';link.rel='noopener noreferrer';
  }
  function renderInline(parent,line,id) {
    const tokens=/(!?)\[([^\]]*)\]\(([^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;
    let end=0;
    for (const match of line.matchAll(tokens)) {
      parent.append(line.slice(end,match.index));
      end=match.index+match[0].length;
      if (match[4]) add(parent,'strong',match[4]);
      else if (match[5]) add(parent,'code',match[5]);
      else {
        const url=urlFor(match[3],id);
        if (!url) parent.append(match[2]);
        else if (match[1]) {
          const image=add(parent,'img');
          image.src=url;image.alt=match[2];image.loading='lazy';
        } else externalLink(parent,match[2],url);
      }
    }
    parent.append(line.slice(end));
  }
  function renderText(parent,text,id) {
    let code=null;
    let list=null;
    let paragraph=null;
    for (const line of String(text||'').split(/\r?\n/)) {
      if (/^\s*```/.test(line)) {
        if (code) code=null;
        else code=add(add(parent,'pre'),'code');
        list=paragraph=null;
      } else if (code) code.append(line+'\n');
      else if (!line.trim()) list=paragraph=null;
      else if (/^#{1,6}\s+/.test(line)) {
        renderInline(add(parent,'h3'),line.replace(/^#{1,6}\s+/,''),id);
        list=paragraph=null;
      } else if (/^\s*(?:[-*+]\s|\d+[.]\s)/.test(line)) {
        const tag=/^\s*\d/.test(line)?'ol':'ul';
        if (list?.localName!==tag) list=add(parent,tag);
        renderInline(add(list,'li'),line.replace(/^\s*(?:[-*+]|\d+\.)\s+/,''),id);
        paragraph=null;
      } else {
        if (!paragraph) paragraph=add(parent,'p');else paragraph.append('\n');
        renderInline(paragraph,line,id);
        list=null;
      }
    }
  }

  async function openCard(section,card,back,password) {
    const version=leaf(back,title(card),[harborDestinations[section].subject,formatDate(card.publishedAt),catalog.offline?'离线示例':''].filter(Boolean).join(' · '));
    const loading=status(panel,'正在打开正文…');
    reading=new AbortController();
    try {
      const data=await catalog.body(card,reading.signal,password);
      if (version!==pageVersion) return;
      loading.remove();
      const article=add(panel,'article','','guide-body');
      const cover=urlFor(data.cover?.url,card.id);
      if (cover) {const image=add(article,'img');image.src=cover;image.alt=title(card)+'的封面';}
      if (data.project?.oneLineIntro) add(article,'p',data.project.oneLineIntro);
      renderText(article,data.bodyMarkdown,card.id);
      const project=data.project;
      if (project) {
        if (Array.isArray(project.techStack) && project.techStack.length) add(article,'p',project.techStack.join(' / '));
        if (project.projectPeriod) add(article,'p',project.projectPeriod);
        for (const [key,name] of [['backgroundMarkdown','项目背景'],['responsibilityMarkdown','个人职责'],['resultMarkdown','项目成果']]) {
          if (!project[key]) continue;
          add(article,'h3',name);
          renderText(article,project[key],card.id);
        }
        for (const [key,label] of [['demoUrl','查看演示'],['sourceUrl','查看源码']]) {
          const url=urlFor(project[key],card.id);
          if (url) externalLink(add(article,'p'),label,url);
        }
      }
    } catch (error) {
      if (version!==pageVersion) return;
      loading.remove();
      if (error.status===403 || error.status===429) {
        const form=add(panel,'form','','guide-unlock');
        const label=add(form,'label',error.status===429?'尝试次数较多，请稍后再试。':password===undefined?'这篇内容需要密码。':'密码未通过，请重试。');
        const input=add(label,'input');
        input.type='password';input.required=true;input.autocomplete='off';input.setAttribute('aria-label','内容密码');
        // Typing "l" is text entry here, even though it closes the guide elsewhere.
        input.addEventListener('keydown',event=>{if (event.code==='KeyL') event.stopPropagation();});
        input.focus({preventScroll:true});
        const submit=add(form,'button','解锁阅读');
        submit.type='submit';
        form.addEventListener('submit',event=>{
          event.preventDefault();
          const value=input.value;
          form.reset();
          openCard(section,card,back,value);
        });
      } else if (error.status===404) status(panel,'这篇内容已无法公开访问。');
      else problem('暂时无法读取正文。',()=>openCard(section,card,back));
    }
  }
  new MutationObserver(()=>{
    if (book.open && !inReader) overview(false);
    if (!book.open) reset(false,false);
  }).observe(book,{attributes:true,attributeFilter:['open']});
  window.addEventListener('harbor-read',event=>{
    const {sectionId,card}=event.detail || {};
    if (!Object.hasOwn(harborDestinations,sectionId)) return;
    if (!book.open) book.showModal();
    if (sectionId==='profile') profile();
    else if (card && typeof card.id==='string' && !['.','..'].includes(card.id)) openCard(sectionId,card,()=>sectionPage(sectionId,1));
    else sectionPage(sectionId,1);
  });
})();
