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
    bio:'你好，欢迎进来坐坐。我喜欢做网页，也喜欢记录那些容易被日常忽略的事。这间书房收着我写过的东西，以及还没想清楚、想继续做下去的点子。',
    experiences:[{type:'education',organization:'示例大学',description:'软件工程',startDate:'2023',endDate:'2027'},
      {type:'internship',organization:'示例工作室',description:'参与网页开发与设计。',startDate:'2026'}],
    contacts:[{label:'邮箱',value:'hello@example.com'}],
  },true);
  const response = await request('/api/v1/profile',{signal,credentials:'omit',cache:'no-store'});
  if (!response.ok) throw new Error('Public profile request failed');
  const {data} = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid public profile response');
  return workshopProfileData(data);
}

function createWorkshopProfile() {
  const card = document.querySelector('#workshop-profile');
  const title = document.querySelector('#workshop-title');
  const body = document.querySelector('#workshop-copy');
  const lamp = document.querySelector('#workshop-lamp');
  let pending;

  function element(parent, tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }
  function fold(label) {
    const details = element(body,'details','','workshop-fold');
    element(details,'summary',label);
    return details;
  }
  function populate(profile) {
    body.replaceChildren();
    const {avatar,nickname,location,bio,experiences,contacts,socialLinks,resume,sample} = profile;
    if (sample) element(body,'p','离线示例','workshop-sample');
    if (!avatar && !nickname && !location && !bio && !experiences.length && !contacts.length && !socialLinks.length && !resume) {
      element(body,'p','暂未提供公开资料。');
      return;
    }
    if (avatar || nickname || location) {
      const identity = element(body,'div','','workshop-identity');
      if (avatar) {
        const image = element(identity,'img','','workshop-avatar');
        image.alt = nickname ? `${nickname}的头像` : '作者头像';
        image.addEventListener('error',() => image.remove(),{once:true});
        image.src = avatar;
      }
      const name = element(identity,'div');
      if (nickname) element(name,'h2',nickname);
      if (location) element(name,'p',location,'workshop-location');
    }
    if (bio) {
      const letters = Array.from(bio);
      const excerpt = letters.length > 150 ? letters.slice(0,150).join('') + '…' : bio;
      const paragraph = element(body,'p',excerpt,'workshop-bio');
      if (excerpt !== bio) {
        const toggle = element(body,'button','展开简介','workshop-more');
        toggle.type = 'button';
        toggle.setAttribute('aria-expanded','false');
        toggle.addEventListener('click',() => {
          const open = toggle.getAttribute('aria-expanded') !== 'true';
          toggle.setAttribute('aria-expanded',String(open));
          paragraph.textContent = open ? bio : excerpt;
          toggle.textContent = open ? '收起简介' : '展开简介';
        });
      }
    }
    if (experiences.length) {
      const list = element(fold('经历簿'),'ol','','workshop-experiences');
      for (const item of experiences) {
        const row = element(list,'li');
        element(row,'p',[item.type,item.period].filter(Boolean).join(' · '),'workshop-meta');
        if (item.organization) element(row,'h3',item.organization);
        if (item.description) element(row,'p',item.description);
      }
    }
    if (contacts.length || socialLinks.length) {
      const list = element(fold('联系方式与社交链接'),'ul','','workshop-contacts');
      for (const item of [...contacts,...socialLinks]) {
        const row = element(list,'li');
        element(row,'span',item.label);
        if (item.href) element(row,'a',item.value).href = item.href;
        else element(row,'span',item.value);
      }
    }
    if (resume) element(body,'a','下载 PDF 简历','workshop-resume').href = resume;
  }

  async function load() {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    body.replaceChildren();
    const status = element(body,'p','正在读取作者资料…');
    status.setAttribute('role','status');
    try {
      const profile = await readWorkshopProfile(location.protocol,fetch,controller.signal);
      if (!controller.signal.aborted) populate(profile);
    } catch {
      if (controller.signal.aborted) return;
      status.textContent = '暂时无法读取作者资料。';
      const retry = element(body,'button','重试','workshop-more');
      retry.addEventListener('click',load);
    }
  }
  function show(action) {
    lamp.textContent = action;
    card.hidden = false;
    card.scrollTop = 0;
    title.focus({preventScroll:true});
    load();
  }
  function hide() {
    pending?.abort();
    card.hidden = true;
  }
  return {show,hide,setLamp:action => {lamp.textContent=action;}};
}
