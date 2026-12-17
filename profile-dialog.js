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
        <div class="profile-identity">${portrait ? `<img class="profile-face" alt="" width="52" height="52" loading="lazy" src="${portrait}">` : ''}<div><strong>${escape(record.name)}</strong><small>${meta}</small></div></div>
        <div class="profile-buttons">
          ${config ? `<button type="button" class="primary" data-profile-action="load" data-id="${id}">载入</button>` : ''}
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

    function showLookup({ profile, expires }) {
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

    async function lookup(uid) {
      state.message = '';
      state.error = '';
      state.profile = null;
      state.uid = uid.trim();
      if (!P.uidPattern.test(state.uid)) { state.error = '请输入有效的 9 位或 10 位 UID。'; render(); return; }
      const requestedUid = state.uid;
      const cached = cache.get(requestedUid);
      if (cached?.expires > Date.now()) {
        showLookup(cached);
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
        showLookup(entry);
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

    dialog.addEventListener('input', event => {
      if(event.target.id==='profile-search'){
        const q=event.target.value.trim().toLowerCase();
        let matches=0;
        for(const row of dialog.querySelectorAll('.profile-record')){
          row.hidden=!row.textContent.toLowerCase().includes(q);
          if(!row.hidden)matches++;
        }
        dialog.querySelector('#profile-no-match').hidden=matches>0;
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
