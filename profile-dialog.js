(function (global) {
  'use strict';
  const P = global.GProfiles;
  const E = global.GEngine;
  const legacyRelay = 'https://genshin-stat-lab-nian.xiningyang602.chatgpt.site';
  const pagesRelay = 'https://teyvat-uid-xiningyang602.pages.dev';
  const useLocal = () => /^genshin-stat-lab-nian\.[\w-]+\.chatgpt\.site$/.test(location.hostname) ||
    ['localhost', '127.0.0.1'].includes(location.hostname);

  async function requestProfile(uid, signal) {
    const path = '/api/profile/' + uid;
    const options = { credentials: 'omit', referrerPolicy: 'no-referrer', signal };
    if (useLocal()) return fetch(path, options);
    try {
      const reply = await fetch(pagesRelay + path, options);
      // Only switch hosts for connectivity failures, never to retry an Enka rate limit.
      if (![403, 522, 523, 525, 526].includes(reply.status)) return reply;
    } catch (error) {
      if (signal.aborted || !(error instanceof TypeError)) throw error;
    }
    return fetch(legacyRelay + path, options);
  }
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const number = value => Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 3 });
  const date = time => new Date(time).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Shanghai' });

  function gearValue(key, value) {
    return escape(E.LABELS[key]) + ' ' + number(value) + (P.isPercent(key) ? '%' : '');
  }

  function piecesList(pieces) {
    if (!Array.isArray(pieces) || !pieces.length) return '';
    return '<div class="profile-pieces">' + pieces.map(piece => '<div class="profile-piece"><strong>' +
      escape(piece.label) + ' · +' + escape(piece.level) + '</strong><small>' + escape(piece.set) + '</small><span>' +
      gearValue(piece.main.key, piece.main.value) + '</span><small>' + Object.entries(piece.subs || {}).map(([key, value]) => gearValue(key, value)).join(' · ') + '</small></div>').join('') + '</div>';
  }

  function snapshotLine(panel) {
    const labels = { hp: '生命', atk: '攻击', def: '防御', mastery: '精通', cpct: '暴率', cdmg: '暴伤', recharge: '充能' };
    if (!panel || !Object.keys(panel).length) return '';
    return '<p class="profile-muted">公开展示面板 · ' + Object.entries(labels).filter(([key]) => Number.isFinite(panel[key]))
      .map(([key, label]) => label + ' ' + number(panel[key]) + (['cpct', 'cdmg', 'recharge'].includes(key) ? '%' : '')).join('　') + '</p>';
  }

  function mount({ getConfig, normalize, apply, applyMember, download, toast, canApply }) {
    const offline = location.protocol === 'file:';
    const dialog = document.createElement('dialog');
    dialog.className = 'profile-dialog';
    dialog.setAttribute('aria-labelledby', 'profile-dialog-title');
    document.body.append(dialog);
    const state = { uid: '', profile: null, selected: 0, error: '', message: '', controller: null, deleteId: '', viewId: '', tab: 'saved' };
    const cache = new Map();
    let teamSlot = null;
    let chosen = new Set();
    let draft = null, repair = null, searchText = '';
    let lastTrigger;

    function savedList() {
      try { return P.records(localStorage); }
      catch { state.error = '浏览器当前无法读取本地档案。'; return []; }
    }

    function updateSourceLink() {
      const link = dialog.querySelector('[data-profile-source]');
      if (!link) return;
      link.hidden = !P.uidPattern.test(state.uid);
      if (link.hidden) link.removeAttribute('href');
      else link.href = `https://enka.network/api/uid/${state.uid}/`;
    }

    function render() {
      const records = savedList();
      const avatar = state.profile?.avatars[state.selected];
      const current = getConfig();
      if(draft!==null){renderParty(records);return;}
      if(repair&&state.tab==='saved'){
        const record=records.find(r=>r.id===repair);
        if(record?.preview&&!record.config){renderRepair(record);return;}
        repair=null;
      }
      if(teamSlot!==null){
        const available=records.filter(r=>r.config||r.preview?.support);
        dialog.innerHTML=`<div class="profile-heading"><h2 id="profile-dialog-title">从档案选择队友 ${teamSlot+1}</h2>
          <button class="soft-btn" type="button" data-profile-action="close">关闭</button></div>
          ${state.error?`<p class="profile-error" role="alert">${escape(state.error)}</p>`:''}
          ${available.length?`<input type="search" class="profile-search" id="profile-search" aria-label="搜索队友档案" placeholder="搜索角色、武器、套装或 UID">
            <p class="profile-muted">只替换这个位置。档案中的原队伍和敌人设置不会带入。</p>
            <ul class="profile-records">${available.map(record=>recordRow(record,current)).join('')}</ul>
            <p class="profile-muted" id="profile-no-match" hidden>没有匹配的档案</p>`:
            '<p class="profile-muted">暂无可用队友。请先在「角色档案」保存配置或通过 UID 批量保存。</p>'}`;
        return;
      }
      dialog.innerHTML = `
        <div class="profile-heading">
          <h2 id="profile-dialog-title">角色档案</h2>
          <button type="button" class="soft-btn" data-profile-action="close" aria-label="关闭角色档案">关闭</button>
        </div>
        <div class="profile-tabs" aria-label="档案页面">
          <button type="button" class="soft-btn" data-profile-action="saved" aria-pressed="${state.tab === 'saved'}">已保存${records.length ? `（${records.length}）` : ''}</button>
          <button type="button" class="soft-btn" data-profile-action="uid" aria-pressed="${state.tab === 'uid'}">通过 UID 导入</button>
          ${records.length&&state.tab==='saved'?'<button type="button" class="primary start-party" data-profile-action="party">多选组队</button>':''}
        </div>
        ${state.error ? `<p class="profile-error" role="alert">${escape(state.error)}</p>` : ''}
        ${state.message ? `<p class="profile-muted" role="status">${escape(state.message)}</p>` : ''}
        ${state.tab === 'uid' ? `
          <form class="profile-form" data-profile-form="uid">
            <div class="field">
              <label for="profile-uid">原神 UID</label>
              <input id="profile-uid" name="uid" type="text" inputmode="numeric" autocomplete="off" maxlength="32" value="${escape(state.uid)}"${state.controller ? ' readonly' : ''} required>
            </div>
            ${offline ? '' : `<button type="submit" class="primary"${state.controller ? ' disabled' : ''}>${state.controller ? '查询中…' : '查询展示角色'}</button>`}
          </form>
          <p class="profile-muted">${offline ? '离线版只导入 JSON 文件，已有文件可直接选择，无需填写 UID。' : '请在游戏名片中添加展示角色并打开「显示角色详情」。查询会通过本站服务将 UID 发给 Enka.Network。'+(useLocal()?'':'主线路无法连接时会尝试备用线路。')}</p>
          <details class="profile-json"${offline || state.error ? ' open' : ''}><summary>用公开面板 JSON 导入</summary>
            <p class="profile-muted">联网时可在上方输入 UID，打开 Enka 原始数据并另存为 .json 文件，再在这里选择文件。</p>
            <div class="profile-buttons">
              <a data-profile-source hidden target="_blank" rel="noopener noreferrer">打开 Enka 原始数据</a>
              <button class="soft-btn" type="button" data-profile-action="open-json">选择 JSON 文件</button>
            </div>
          </details>
          <input type="file" class="hidden" id="profile-json-file" accept=".json,application/json">
          ${avatar ? `<div class="profile-showcase">
            ${state.profile.avatars.length>1?batchControls():''}
            <div class="field"><label for="profile-character">展示角色</label>
              <select id="profile-character">${state.profile.avatars.map((entry, index) => `<option value="${index}"${index === state.selected ? ' selected' : ''}>${escape(entry.name)}</option>`).join('')}</select>
            </div>
            <h3>${escape(avatar.name)}${Number.isFinite(avatar.level) ? ' · ' + avatar.level + '级' : ''}${Number.isInteger(avatar.cons) ? ' · ' + avatar.cons + '命' : ''}</h3>
            ${avatar.weapon ? `<p>${escape(avatar.weapon.name)} · ${avatar.weapon.level}级 · 精${avatar.weapon.refinement} · 培养天赋 ${Object.values(avatar.talents).map(n => Number.isFinite(n) ? n : '—').join('/')}</p>` : ''}
            ${snapshotLine(avatar.panel)}
            ${piecesList(avatar.pieces)}
            ${avatar.pieces.some(piece => piece.approximate) ? '<p class="profile-muted">部分词条采用公开接口显示值。</p>' : ''}
            ${avatar.issues.length ? `<p class="profile-muted">${escape(avatar.issues.join(' '))}</p>` : ''}
            <button class="primary" type="button" data-profile-action="save-profile">${avatar.input ? '保存并载入词条收益' : '保存供查阅'}</button>
          </div>` : ''}
        ` : `
          <form class="profile-form" data-profile-form="save">
            <div class="field">
              <label for="profile-name">档案名称</label>
              <input id="profile-name" name="name" type="text" maxlength="80" placeholder="${escape(current.character)}">
            </div>
            <button type="submit" class="primary">保存当前配置</button>
          </form>
          <p class="profile-muted">档案随当前浏览器保存。换设备可导出备份后再导入。</p>
          <div class="profile-buttons">
            <button type="button" class="soft-btn" data-profile-action="backup"${records.length ? '' : ' disabled'}>导出档案备份</button>
            <button type="button" class="soft-btn" data-profile-action="restore">导入档案备份</button>
          </div>
          <input type="file" class="hidden" id="profile-backup-file" accept=".json,application/json">
          ${records.length ? '<ul class="profile-records">' + records.map(record => recordRow(record)).join('') + '</ul>' : '<p class="profile-muted">暂无已保存的档案。</p>'}
        `}`;
      updateSourceLink();
    }

    function renderParty(records){
      const byId=new Map(records.map(r=>[r.id,r]));
      const selected=draft.map(id=>byId.get(id));
      const nameOf=r=>r?.config?.character||r?.preview?.name||'';
      const key=r=>E.character(nameOf(r))?.id;
      const face=r=>{
        const src=r&&global.GPortraits?.src(nameOf(r),r.config?.travelerGender||r.preview?.travelerGender);
        return src?`<img class="team-face" alt="" width="42" height="42" src="${src}">`:'';
      };
      const seats=['主C','辅助 1','辅助 2','辅助 3'].map((label,i)=>{
        const r=selected[i];
        return r?`<button type="button" data-profile-action="party-toggle" class="draft-seat filled" data-id="${escape(r.id)}" aria-label="移除${label} ${escape(nameOf(r))}"><span>${label}</span>${face(r)}<strong>${escape(nameOf(r))}</strong><i aria-hidden="true">×</i></button>`:
          `<div class="draft-seat"><span>${label}</span><span aria-hidden="true">＋</span><strong>待选</strong></div>`;
      }).join('');
      const list=records.map(r=>{
        const i=draft.indexOf(r.id),cfg=r.config,preview=r.preview,name=nameOf(r);
        const duplicate=i<0&&selected.some(t=>key(t)===key(r));
        const reason=duplicate?'已在队中':!cfg&&!preview?.support?'需补全':!cfg&&!draft.length?'仅辅助':i<0&&draft.length===4?'已满':'';
        const set=cfg?.sets?.find(s=>s.count>=4)?.name;
        const meta=[name,cfg?.weapon||preview?.weapon?.name,set,cfg?cfg.cons+'命':'需补面板',date(r.savedAt)].filter(Boolean).map(escape).join(' · ');
        return `<li class="profile-record draft-row">
          <button type="button" data-profile-action="party-toggle" data-id="${escape(r.id)}" aria-pressed="${i>=0}" ${reason?'disabled':''}>
            ${face(r)}<span><strong>${escape(r.name)}</strong><small>${meta}</small></span>
            <span class="draft-badge">${reason||(i===0?'主C':i>0?'辅助 '+i:'选择')}</span>
          </button></li>`;
      }).join('');
      dialog.innerHTML=`<div class="draft-header">
        <div class="profile-heading"><h2 id="profile-dialog-title">多选组队</h2><button class="soft-btn" type="button" data-profile-action="party-back">返回档案</button></div>
        <div class="draft-seats">${seats}</div>
        <div class="draft-actions"><small>按点选顺序组队，首位为主C。再点一次可移除。</small>
          <button type="button" class="primary" data-profile-action="party-apply" ${draft.length&&selected[0]?.config?'':'disabled'}>载入队伍（${draft.length}/4）</button></div>
        ${state.error?`<p class="profile-error" role="alert">${escape(state.error)}</p>`:''}
        <input type="search" id="profile-search" class="profile-search" aria-label="搜索组队档案" placeholder="搜索角色、武器、套装或 UID" value="${escape(searchText)}">
      </div><ul class="profile-records">${list}</ul><p class="profile-muted" id="profile-no-match" hidden>没有匹配的档案</p>`;
      if(searchText)filterRecords(searchText);
    }

    function renderRepair(record){
      const v=record.preview,uid=P.recordUid(record),problem=P.recoveryIssue(record);
      const c=E.character(v.name);
      const select=(key,title,options,initial='')=>`<div class="field"><label for="repair-${key}">${title}</label><select name="${key}" id="repair-${key}" required><option value="">请选择</option>${options.map(n=>`<option value="${escape(n)}" ${String(n)===String(initial)?'selected':''}>${escape(n)}</option>`).join('')}</select></div>`;
      const talents=['a','e','q'].map((k,i)=>select(k,['普通攻击','元素战技','元素爆发'][i],[1,2,3,4,5,6,7,8,9,10],v.support?.talents?.[k])).join('');
      dialog.innerHTML=`<div class="profile-heading"><h2 id="profile-dialog-title">${escape(v.name)} · 补全资料</h2><button type="button" class="soft-btn" data-profile-action="repair-back">返回档案</button></div>
        <p class="profile-muted">${escape(problem||(!v.weapon?'这份旧档案没有武器和完整培养资料。':'这份档案缺少完整培养资料。'))} 原档案会保留，补全后另存。</p>
        ${uid&&!offline?`<button type="button" class="primary" data-profile-action="repair-query">重新查询 UID</button><p class="profile-muted">读取当前公开展示，装备可能已变动。请在游戏名片中展示${escape(v.name)}并公开详情。</p>`:''}
        <p role="alert" class="profile-error" hidden></p>
        ${problem?'<p>请重新查询或导入完整的公开面板 JSON。</p>':`
        <form data-profile-form="repair">
          <h3>沿用旧档案的五件圣遗物</h3>
          <p class="profile-muted">按实际培养等级填写，不含命座加级。新选武器按满级计算，未满级请用 UID 或原始 JSON 重新导入。</p>
          <div class="fields">
            ${select('level','角色等级',Object.keys(c.stats.details).reverse(),v.support?.level)}
            ${select('cons','命座',[0,1,2,3,4,5,6],v.support?.cons)}
            ${select('weapon','武器',global.GDATA.weapons.filter(w=>w.type===c.weapon).map(w=>w.name).sort((a,b)=>a.localeCompare(b,'zh-CN')),v.weapon?.name)}
            ${select('refine','精炼等级',[1,2,3,4,5],v.weapon?.refinement)}
            ${talents}
          </div>
          <button type="submit" class="primary">另存并载入</button>
        </form>`}${piecesList(v.pieces)}`;
    }

    function batchControls(){
      const avatars=state.profile.avatars;
      return `<div class="profile-batch">
        <button type="button" class="primary" data-profile-action="batch" ${chosen.size?'':'disabled'}>${batchLabel()}</button>
        <details><summary>选择角色</summary>
          <label><input type="checkbox" data-batch-all ${chosen.size===avatars.length?'checked':''}>全选</label>
          <div class="profile-checks">${avatars.map((a,i)=>{
            const src=global.GPortraits?.src(a.name,a.gender);
            return `<label><input type="checkbox" data-batch-index="${i}" ${chosen.has(i)?'checked':''}>${src?`<img width="32" height="32" alt="" src="${src}">`:''}<span>${escape(a.name)}${a.input?'':'<small>资料不全</small>'}</span></label>`;
          }).join('')}</div>
        </details>
        <small>相同配装自动跳过，新配装另存。批量保存不会切换主C。</small>
      </div>`;
    }

    function batchLabel(){
      return (chosen.size===state.profile.avatars.length?'全部保存':'保存已选')+'（'+chosen.size+'）';
    }

    function recordRow(record,current) {
      const config = record.config;
      const preview = record.preview || (config?.artifactInputSource === P.source ? config.profileEquipment : null);
      const id = escape(record.id);
      const character = config?.character || preview?.name || '';
      const portrait = global.GPortraits?.src(character,config?.travelerGender || preview?.travelerGender);
      const weapon = config?.weapon || preview?.weapon?.name || '';
      if(teamSlot!==null){
        const key=E.character(character)?.id;
        const inTeam=[current.character,...current.teammates.map((t,i)=>i!==teamSlot?t?.character:null)]
          .some(name=>name&&E.character(name)?.id===key);
        const set=config?.sets?.find(s=>s.count>=4)?.name;
        const cons=config?.cons??preview?.support?.cons;
        const subtitle=[character,cons!=null?cons+'命':'',weapon,set,date(record.savedAt)].filter(Boolean).map(escape).join(' · ');
        return `<li class="profile-record"><div class="profile-identity">
          ${portrait?`<img class="profile-face" alt="" width="48" height="48" loading="lazy" src="${portrait}">`:''}
          <div><strong>${escape(record.name)}</strong><small>${subtitle}</small>${config?'':'<small>需补填辅助面板</small>'}</div></div>
          <button class="${inTeam?'soft-btn':'primary'}" type="button" data-profile-action="use-member" data-id="${id}" ${inTeam?'disabled':''}>${inTeam?'已在队中':'选用'}</button></li>`;
      }
      const team = config?.teammates?.filter(entry => entry.character).map(entry => entry.character).join('、');
      const meta = [character, weapon, team, date(record.savedAt)].filter(Boolean).map(escape).join(' · ');
      return `<li class="profile-record">
        <div class="profile-identity">${portrait ? `<img class="profile-face" alt="" width="52" height="52" loading="lazy" src="${portrait}">` : ''}<div><strong>${escape(record.name)}</strong><small>${meta}</small>${config?'':`<small>仅供查阅 · ${escape(P.recoveryIssue(record)||(!weapon?'缺少武器等资料':'缺少培养资料'))}</small>`}</div></div>
        <div class="profile-buttons">
          ${config ? `<button type="button" class="primary" data-profile-action="load" data-id="${id}">载入</button>` : `<button type="button" class="soft-btn" data-profile-action="repair" data-id="${id}">补全资料</button>`}
          ${preview ? `<button type="button" class="soft-btn" data-profile-action="view" data-id="${id}" aria-expanded="${state.viewId === record.id}">装备</button>` : ''}
          <button type="button" class="soft-btn" data-profile-action="delete" data-id="${id}" aria-label="删除${escape(record.name)}">删除</button>
        </div>
        ${state.deleteId === record.id ? `<div class="profile-record-detail profile-buttons">删除此档案？<button type="button" class="soft-btn" data-profile-action="confirm-delete" data-id="${id}">确认删除</button><button type="button" class="soft-btn" data-profile-action="cancel-delete">取消</button></div>` : ''}
        ${preview && state.viewId === record.id ? `<div class="profile-record-detail">${snapshotLine(preview.panel)}${piecesList(preview.pieces)}</div>` : ''}
      </li>`;
    }

    function showProfile(profile) {
      state.profile = profile;
      chosen=new Set(profile.avatars.map((_,i)=>i));
      state.uid = state.profile.uid;
      state.selected = Math.max(0, state.profile.avatars.findIndex(avatar => avatar.name === getConfig().character));
    }

    function showLookup({ profile, expires },target) {
      if(target&&profile){
        const index=profile.avatars.findIndex(a=>a.name===target);
        if(index<0){state.error=target+'目前不在公开展示中，请在游戏名片中添加并公开详情。';return;}
        showProfile(profile);
        state.selected=index;
        state.message='已定位到'+target+'，请核对当前装备后保存，旧档案会保留。';
        return;
      }
      if (profile) showProfile(profile);
      else state.error = '未返回角色详情。请在游戏名片中添加展示角色并打开「显示角色详情」。';
      if (expires > Date.now()) {
        const time = new Date(Math.ceil(expires / 1000) * 1000).toLocaleTimeString('zh-CN', { hour12: false });
        state.message = `本次查询结果已缓存。如果刚换过装备或展示角色，请在 ${time} 后重新查询。`;
      }
    }

    function cancelLookup() {
      state.controller?.abort();
      state.controller = null;
    }

    async function lookup(uid,target) {
      state.message = '';
      state.error = '';
      state.profile = null;
      state.uid = uid.trim();
      if (!P.uidPattern.test(state.uid)) { state.error = '请输入有效的 9 位或 10 位 UID。'; render(); return; }
      const requestedUid = state.uid;
      const cached = cache.get(requestedUid);
      if (cached?.expires > Date.now()) {
        showLookup(cached,target);
        render();
        return;
      }
      if (offline) { state.error = '离线版请用下方的 JSON 导入。'; render(); return; }
      const controller = new AbortController();
      state.controller = controller;
      render();
      const timeout = setTimeout(() => controller.abort('timeout'), 15000);
      try {
        const response = await requestProfile(requestedUid, controller.signal);
        if (response.status === 403) throw Error('当前网络无法访问面板服务，请试试下方的 Enka 原始数据和 JSON 导入。');
        if (response.status === 400) throw Error('查询服务未接受这个 UID，请核对数字和位数。');
        if (response.status === 404) throw Error('找不到这个公开展示，请核对 UID 和游戏名片的展示设置。');
        if (response.status === 429) throw Error('查询过于频繁，请稍后重试。');
        if (!response.ok) {
          const info = await response.json().catch(() => null);
          if (info?.upstreamStatus === 424) throw Error('游戏维护或版本更新期间，公开面板暂不可用。请稍后再查。');
          if (info?.error === 'timeout' || info?.upstreamStatus === 504) throw Error('面板服务等待上游数据超时，请稍后重试。');
          throw Error('公开面板服务暂时不可用。请稍后重试，或用 JSON 导入。');
        }
        const payload = await response.json();
        if (state.controller !== controller) return;
        if (String(payload?.uid) !== requestedUid || !Array.isArray(payload?.avatarInfoList)) {
          throw Error('面板服务返回的数据不完整或 UID 不符，请重新查询。');
        }
        const profile = payload.avatarInfoList.length ? P.decode(payload, requestedUid) : null;
        const start = Math.min(Date.now(), Number(payload.fetchedAt) || Date.now());
        const expires = start + Math.min(300, Number(payload.ttl) || 0) * 1000;
        const entry = { profile, expires };
        if (expires > Date.now()) {
          if (cache.size >= 8) cache.delete(cache.keys().next().value);
          cache.set(requestedUid, entry);
        }
        showLookup(entry,target);
      } catch (error) {
        if (state.controller !== controller) return;
        if (controller.signal.aborted) state.error = '查询超时。请稍后重试，或打开下方的 Enka 原始数据。';
        else if (error instanceof TypeError) state.error = '浏览器连不上面板服务。请检查网络，或尝试下方的 JSON 导入。';
        else if (error instanceof SyntaxError) state.error = '面板服务返回了无法解析的数据，请稍后再查。';
        else state.error = error.message;
      } finally {
        clearTimeout(timeout);
        if (state.controller === controller) {
          state.controller = null;
          if (dialog.open) render();
        }
      }
    }

    function adopt(config) {
      if (!canApply()) throw Error('当前正在计算或识别截图，请等待结束后载入。');
      apply(config);
      dialog.close();
      toast('配置已载入词条收益');
    }

    function saveProfile() {
      const avatar = state.profile?.avatars[state.selected];
      if (!avatar) return;
      const {config,preview,name}=P.entryFor(state.profile,avatar,getConfig(),normalize);
      if (config && !canApply()) throw Error('当前正在计算或识别截图，请等待结束后载入。');
      const exists=P.alreadySaved(localStorage,{config,preview});
      if(!exists)P.save(localStorage,name,config,preview);
      if (config) { adopt(config); toast(exists?'已载入相同配装，无需重复保存':'角色档案已保存并载入'); return; }
      state.tab = 'saved';
      state.message = exists?'已保存过相同配装。':'展示已保存供查阅。';
      render();
    }

    function importBackup(payload) {
      if (payload?.schema !== P.archiveSchema || !Array.isArray(payload.records) || payload.records.length > 500) throw Error('请选择从角色档案导出的备份。');
      const records = payload.records.map(record => {
        const config = record?.config ? normalize(record.config) : null;
        const preview = record?.preview;
        const validPreview = preview && typeof preview.name === 'string' && Array.isArray(preview.pieces) && preview.pieces.length <= 5 &&
          preview.pieces.every(piece => piece?.main && typeof piece.main.key === 'string' && Number.isFinite(piece.main.value));
        if (!config && !validPreview) throw Error('备份里有无效档案。');
        return { name: record.name, config, preview: validPreview ? preview : null, savedAt: Number.isFinite(record.savedAt) ? record.savedAt : Date.now() };
      });
      const existing = savedList();
      let added = 0;
      for (const record of records) {
        if (existing.some(item => item.name === record.name && item.savedAt === record.savedAt)) continue;
        existing.push(P.save(localStorage, record.name, record.config, record.preview, record.savedAt));
        added++;
      }
      state.message = added ? `已导入 ${added} 份档案。` : '备份中的档案已经保存。';
    }

    dialog.addEventListener('submit', event => {
      event.preventDefault();
      const inputs = new FormData(event.target);
      if (event.target.dataset.profileForm === 'uid') { if (!state.controller) lookup(inputs.get('uid')); return; }
      if(event.target.dataset.profileForm==='repair'){
        try{
          if(!canApply())throw Error('请等待计算或识别完成。');
          const record=savedList().find(r=>r.id===repair);
          const config=P.recoverConfig(record,Object.fromEntries(inputs),normalize);
          if(!P.alreadySaved(localStorage,{config}))P.save(localStorage,record.name+' · 已补全',config,null);
          adopt(config);
        }catch(error){
          const alert=dialog.querySelector('[role="alert"]');
          alert.textContent=storageError(error);alert.hidden=false;alert.scrollIntoView({block:'nearest'});
        }
        return;
      }
      try {
        const config = normalize(getConfig());
        P.save(localStorage, inputs.get('name').trim(), config, null);
        state.error = '';
        state.message = '当前配置已保存。';
      } catch (error) { state.error = storageError(error); }
      render();
    });

    dialog.addEventListener('change', async event => {
      const field = event.target;
      if(state.profile && field.dataset && (field.dataset.batchIndex!==undefined || field.dataset.batchAll!==undefined)){
        const all=dialog.querySelector('[data-batch-all]');
        const boxes=[...dialog.querySelectorAll('[data-batch-index]')];
        if(field===all)boxes.forEach(box=>box.checked=all.checked);
        chosen=new Set(boxes.filter(box=>box.checked).map(box=>Number(box.dataset.batchIndex)));
        all.checked=chosen.size===boxes.length;
        all.indeterminate=chosen.size>0&&!all.checked;
        const button=dialog.querySelector('[data-profile-action="batch"]');
        button.disabled=!chosen.size;button.textContent=batchLabel();
        return;
      }
      if (field.id === 'profile-character') {
        state.selected = Number(field.value);
        render();
        dialog.querySelector('#profile-character')?.focus();
        return;
      }
      if (!['profile-json-file', 'profile-backup-file'].includes(field.id) || !field.files[0]) return;
      if (field.id === 'profile-json-file') {
        cancelLookup();
        state.profile = null;
        state.message = '';
      }
      try {
        if (field.files[0].size > 5000000) throw Error('JSON 文件过大。');
        const text = await field.files[0].text();
        if (!dialog.open || !field.isConnected) return;
        const payload = JSON.parse(text);
        state.error = '';
        state.message = '';
        if (field.id === 'profile-json-file') { showProfile(P.decode(payload)); state.tab = 'uid'; }
        else importBackup(payload);
      } catch (error) { state.error = error instanceof SyntaxError ? '无法读取此 JSON 文件。' : storageError(error); }
      if (dialog.open) render();
    });

    function filterRecords(value){
      const q=value.trim().toLowerCase();
      let matches=0;
      for(const row of dialog.querySelectorAll('.profile-record')){
        row.hidden=!row.textContent.toLowerCase().includes(q);
        if(!row.hidden)matches++;
      }
      dialog.querySelector('#profile-no-match').hidden=matches>0;
    }

    dialog.addEventListener('input', event => {
      if(event.target.id==='profile-search'){
        searchText=event.target.value;
        filterRecords(searchText);
        return;
      }
      if (event.target.id !== 'profile-uid') return;
      state.uid = event.target.value.trim();
      updateSourceLink();
      state.profile = null;
      state.error = state.message = '';
      dialog.querySelectorAll('.profile-showcase, .profile-error, [role="status"]').forEach(node => node.remove());
    });

    dialog.addEventListener('click', event => {
      const button = event.target.closest('button[data-profile-action]');
      if (!button) return;
      const action = button.dataset.profileAction;
      const id = button.dataset.id;
      try {
        if (action === 'close') { dialog.close(); return; }
        if (action === 'backup') { download('原神角色档案备份.json', JSON.stringify({ schema: P.archiveSchema, records: savedList() }, null, 2)); return; }
        if (action === 'restore') { dialog.querySelector('#profile-backup-file').click(); return; }
        if (action === 'open-json') { dialog.querySelector('#profile-json-file').click(); return; }
        state.error = '';
        state.message = '';
        if(action==='party'||action==='party-back'||action==='repair'||action==='repair-back'){
          draft=action==='party'?[]:null;
          repair=action==='repair'?id:null;
          searchText='';state.deleteId='';state.viewId='';
          render();dialog.scrollTop=0;return;
        }
        if(action==='repair-query'){
          const record=savedList().find(r=>r.id===repair);
          if(!record||!P.recordUid(record))throw Error('找不到原 UID。');
          repair=null;state.tab='uid';dialog.scrollTop=0;
          lookup(P.recordUid(record),record.preview.name);return;
        }
        if(action==='party-toggle'&&draft){
          const pos=draft.indexOf(id);
          if(pos>=0)draft.splice(pos,1);
          else if(draft.length<4)draft.push(id);
          const scroll=dialog.scrollTop;
          if(draft.length&&!savedList().find(r=>r.id===draft[0])?.config)state.error='首位需要完整档案，请移除资料不全的角色并重新选择主C。';
          render();dialog.scrollTop=scroll;
          const row=[...dialog.querySelectorAll('.draft-row button')].find(b=>b.dataset.id===id);
          if(row&&!row.disabled)row.focus({preventScroll:true});
          return;
        }
        if(action==='party-apply'&&draft){
          if(!canApply())throw Error('请等待计算或识别结束。');
          const byId=new Map(savedList().map(r=>[r.id,r]));
          const {config,warnings}=P.partyFor(draft.map(key=>byId.get(key)),normalize);
          apply(config);dialog.close();
          toast('已载入 '+draft.length+' 人队伍 · 主C '+config.character+(warnings.length?' · '+warnings.join('、'):''));
          return;
        }
        if(action==='use-member'&&teamSlot!==null){
          if(!canApply())throw Error('请等待当前计算或识别结束。');
          const record=savedList().find(r=>r.id===id);
          if(!record)throw Error('档案不存在，请重新选择。');
          const {mate,notice}=P.teamMember(record,getConfig(),teamSlot,normalize);
          applyMember(teamSlot,mate,notice);
          dialog.close();
          return;
        }
        if(action==='batch'&&state.profile&&chosen.size){
          const {saved,duplicates,previews,failed}=P.saveBatch(localStorage,state.profile,chosen,normalize);
          state.message=`已保存 ${saved} 名角色`+(previews?`，其中 ${previews} 名资料不全`:'')+(duplicates?`，跳过 ${duplicates} 份重复配装`:'')+'。';
          if(failed.length)state.error=failed.map(f=>f.name).join('、')+' 未保存。'+storageError(failed[0].error);
          render();dialog.scrollTop=0;return;
        }
        if (action === 'load') { const record = savedList().find(entry => entry.id === id); if (record?.config) adopt(normalize(record.config)); return; }
        if (action === 'save-profile') { saveProfile(); return; }
        if (action === 'view') state.viewId = state.viewId === id ? '' : id;
        if (action === 'delete') state.deleteId = id;
        if (action === 'cancel-delete') state.deleteId = '';
        if (action === 'confirm-delete') { P.remove(localStorage, id); state.deleteId = ''; }
        if (action === 'saved') cancelLookup();
        if (action === 'saved' || action === 'uid') state.tab = action;
      } catch (error) { state.error = storageError(error); }
      render();
      if (action === 'uid') dialog.querySelector('#profile-uid')?.focus();
    });

    function storageError(error) {
      return ['QuotaExceededError', 'SecurityError'].includes(error.name) ? '浏览器无法写入档案。请检查可用空间及网站存储权限。' : error.message;
    }

    dialog.addEventListener('close', () => {
      cancelLookup();
      state.deleteId = '';
      (lastTrigger?.isConnected ? lastTrigger : document.querySelector('[data-action="profiles"]'))?.focus();
    });

    return {
      open(trigger, preferredTab, slot=null) {
        lastTrigger = trigger;
        teamSlot=slot;
        draft=null;repair=null;searchText='';
        state.error = '';
        state.message = '';
        state.tab = preferredTab === 'uid' || !savedList().length ? 'uid' : 'saved';
        render();
        dialog.showModal();
        dialog.scrollTop=0;
        if (teamSlot===null && state.tab === 'uid') dialog.querySelector('#profile-uid')?.focus();
      },
    };
  }

  global.GProfileDialog = { mount, piecesList };
})(globalThis);
