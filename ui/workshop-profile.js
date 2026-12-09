const workshopExperienceTypes = {education:'教育', internship:'实习', work:'工作'};

function workshopProfileData(data, sample = false) {
  const text = value => typeof value === 'string' ? value.trim() : '';
  const rows = value => Array.isArray(value) ? value : [];
  function link(value, protocols) {
    const raw = text(value);
    if (!raw) return '';
    try {
      const url = new URL(raw, 'https://profile.invalid');
      if (!protocols.includes(url.protocol)) return '';
      return raw.startsWith('/') && !raw.startsWith('//') && url.origin === 'https://profile.invalid'
        ? raw : (raw.includes(':') ? url.href : '');
    } catch {
      return '';
    }
  }
  const links = value => rows(value).flatMap(item => {
    const label = text(item?.label);
    const value = text(item?.value);
    return label && value ? [{label, value, href:link(value,['https:', 'http:', 'mailto:', 'tel:'])}] : [];
  });
  const experiences = rows(data.experiences).flatMap(item => {
    if (!Object.hasOwn(workshopExperienceTypes,item?.type)) return [];
    const organization = text(item.organization);
    const description = text(item.description);
    const period = [text(item.startDate),text(item.endDate)].filter(Boolean).join(' — ');
    return organization || description || period ? [{type:workshopExperienceTypes[item.type],organization,description,period}] : [];
  });
  return {
    sample, nickname:text(data.nickname), bio:text(data.bio), location:text(data.location),
    avatar:link(data.avatar?.url,['https:', 'http:']), contacts:links(data.contacts), socialLinks:links(data.socialLinks),
    experiences, resume:data.resumeDownloadEnabled === true ? '/api/v1/resume/download' : '',
  };
}

async function readWorkshopProfile(protocol, request, signal) {
  if (protocol === 'file:') return workshopProfileData({
    nickname:'见汐', location:'海边',
    bio:'你好，我喜欢做网页，也喜欢记录那些容易被日常忽略的事。这里收着我写过的东西，以及还没想清楚、想继续做下去的点子。',
    experiences:[{type:'education',organization:'示例大学',description:'软件工程',startDate:'2023',endDate:'2027'},
      {type:'internship',organization:'示例工作室',description:'参与网页开发与设计。',startDate:'2026'}],
    contacts:[{label:'邮箱',value:'mailto:hello@example.com'}],
  },true);
  const response = await request('/api/v1/profile',{signal,credentials:'omit',cache:'no-store'});
  if (!response.ok) throw new Error('Public profile request failed');
  const {data} = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid public profile response');
  return workshopProfileData(data);
}

function createWorkshopProfile() {
  const book = document.querySelector('#workshop-profile');
  const title = document.querySelector('#workshop-title');
  const body = document.querySelector('#workshop-copy');
  let pending;
  let selected;

  function element(parent, tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }
  function identity({avatar,nickname,location,bio}) {
    if (!avatar && !nickname && !location && !bio) return false;
    if (avatar || nickname || location) {
      const identity = element(body,'div','','workshop-identity');
      if (avatar) {
        const image = element(identity,'img','','workshop-avatar');
        image.alt = nickname ? `${nickname}的头像` : '作者头像';
        image.addEventListener('error',() => image.remove(),{once:true});
        image.src = avatar;
      }
      if (nickname) element(identity,'h2',nickname);
      if (location) element(identity,'p',location,'workshop-location');
    }
    if (bio) element(body,'p',bio,'workshop-bio');
    return true;
  }
  function experiences({experiences:rows}) {
    if (!rows.length) return false;
    const entry=element(body,'div','','workshop-entry');
    entry.setAttribute('aria-live','polite');
    const pages=element(body,'div','','workshop-pages');
    const previous=element(pages,'button','上一段');
    const count=element(pages,'output');
    const next=element(pages,'button','下一段');
    let index=0;
    function turn(delta) {
      index+=delta;
      const row=rows[index];
      entry.replaceChildren();
      element(entry,'p',[row.type,row.period].filter(Boolean).join(' · '),'workshop-meta');
      if (row.organization) element(entry,'h2',row.organization);
      if (row.description) element(entry,'p',row.description,'workshop-bio');
      count.textContent=`${index+1} / ${rows.length}`;
      const active=document.activeElement;
      previous.disabled=index===0;
      next.disabled=index===rows.length-1;
      if (active===next && next.disabled) previous.focus({preventScroll:true});
      if (active===previous && previous.disabled) next.focus({preventScroll:true});
      body.scrollTop=0;
    }
    previous.addEventListener('click',()=>turn(-1));
    next.addEventListener('click',()=>turn(1));
    pages.hidden=rows.length===1;
    turn(0);
    return true;
  }
  function contacts({contacts,socialLinks,resume}) {
    const channels=[...contacts,...socialLinks];
    if (!channels.length && !resume) return false;
    const list = element(body,'ul','','workshop-contacts');
    for (const item of channels) {
      const row = element(list,'li');
      element(row,'span',item.label,'workshop-meta');
      const label=item.value.replace(/^mailto:/,'').replace(/^tel:/,'');
      if (item.href) element(row,'a',label).href = item.href;
      else element(row,'span',label);
    }
    if (resume) element(body,'a','下载 PDF 简历','workshop-resume').href = resume;
    return true;
  }
  const populate={identity,experiences,contacts};

  function present(profile,chapter) {
    body.replaceChildren();
    if (!populate[chapter.id](profile)) element(body,'p','暂无公开资料。');
    if (profile.sample) element(body,'p','离线示例','workshop-sample');
  }

  async function load() {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const chapter=selected;
    if (body.contains(document.activeElement)) body.focus({preventScroll:true});
    body.replaceChildren();
    const status = element(body,'p','正在读取作者资料…');
    status.setAttribute('role','status');
    try {
      const profile = await readWorkshopProfile(location.protocol,fetch,controller.signal);
      if (!controller.signal.aborted) present(profile,chapter);
    } catch {
      if (controller.signal.aborted) return;
      status.textContent = '暂时无法读取作者资料。';
      const retry = element(body,'button','重试');
      retry.addEventListener('click',load);
    }
  }
  function open(chapter) {
    selected=chapter;
    title.textContent=chapter.title;
    body.scrollTop=0;
    load();
  }
  function place(ready) {
    if (!selected || !ready || !book.hidden) return;
    book.hidden=false;
    title.focus({preventScroll:true});
  }
  book.addEventListener('keydown',event=>{
    if (event.key!=='Tab') return;
    const items=[...book.querySelectorAll('a[href],button:enabled,[tabindex="0"]')]
      .filter(item=>item.getClientRects().length);
    const first=items[0], last=items[items.length-1];
    if (event.shiftKey && (document.activeElement===first || document.activeElement===title)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement===last) {
      event.preventDefault();
      first.focus();
    }
  });
  function hide() {
    pending?.abort();
    selected=null;
    book.hidden=true;
    body.replaceChildren();
  }
  return {open,place,hide};
}
