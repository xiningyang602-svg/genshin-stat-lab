(function (global) {
  'use strict';
  const E = global.GEngine;
  const D = global.GDATA;
  const catalog = global.GProfileCatalog;
  const uidPattern = /^[1-9]\d{8,9}$/;
  const recordPrefix = 'teyvat-stat-lab-profile-v1:';
  const archiveSchema = 'teyvat-stat-lab-profiles-v1';
  const source = 'UID 公开展示';
  const slots = [
    ['flower', 'EQUIP_BRACER', '生之花', ['hpPlus']],
    ['plume', 'EQUIP_NECKLACE', '死之羽', ['atkPlus']],
    ['sands', 'EQUIP_SHOES', '时之沙', ['atkPct', 'hpPct', 'defPct', 'mastery', 'recharge']],
    ['goblet', 'EQUIP_RING', '空之杯', ['atkPct', 'hpPct', 'defPct', 'mastery', 'phy', ...Object.keys(E.MAIN).filter(key => key.startsWith('dmg_'))]],
    ['circlet', 'EQUIP_DRESS', '理之冠', ['atkPct', 'hpPct', 'defPct', 'mastery', 'cpct', 'cdmg', 'heal']],
  ];
  const stats = {
    HP: ['hpPlus', 2], HP_PERCENT: ['hpPct', 3], ATTACK: ['atkPlus', 5], ATTACK_PERCENT: ['atkPct', 6],
    DEFENSE: ['defPlus', 8], DEFENSE_PERCENT: ['defPct', 9], CRITICAL: ['cpct', 20], CRITICAL_HURT: ['cdmg', 22],
    CHARGE_EFFICIENCY: ['recharge', 23], HEAL_ADD: ['heal', 26], ELEMENT_MASTERY: ['mastery', 28], PHYSICAL_ADD_HURT: ['phy', 30],
    FIRE_ADD_HURT: ['dmg_pyro', 40], ELEC_ADD_HURT: ['dmg_electro', 41], WATER_ADD_HURT: ['dmg_hydro', 42],
    GRASS_ADD_HURT: ['dmg_dendro', 43], WIND_ADD_HURT: ['dmg_anemo', 44], ROCK_ADD_HURT: ['dmg_geo', 45], ICE_ADD_HURT: ['dmg_cryo', 46],
  };
  const properties = new Map(Object.values(stats).map(([key, id]) => [id, key]));
  const travelerElements = { 2: '火', 3: '水', 4: '风', 5: '冰', 6: '岩', 7: '雷', 8: '草' };
  const round = value => Number(value.toFixed(6));
  const isPercent = key => !['hpPlus', 'atkPlus', 'defPlus', 'mastery'].includes(key);
  const validInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const affixValue = (key, value) => value * (isPercent(key) ? 100 : 1);
  const readProperty = prop => typeof prop === 'string' && prop.startsWith('FIGHT_PROP_') && Object.hasOwn(stats, prop.slice(11)) ? stats[prop.slice(11)] : [];
  const roundedMatch = (key, actual, shown) => Math.abs(actual - shown) <= (isPercent(key) ? .05001 : .50001);

  function sumTiers(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const result = {};
    for (const id of list) {
      const match = /^501(\d{2})([1-4])$/.exec(String(id));
      const key = match && (match[1] === '24' ? 'mastery' : properties.get(Number(match[1])));
      const value = key && D.substatTiers[key]?.[Number(match[2]) - 1];
      if (!Number.isFinite(value)) return null;
      result[key] = round((result[key] || 0) + value);
    }
    return result;
  }

  function readPiece(item, slot) {
    const [key, , label, allowed] = slot;
    const flat = item.flat;
    const level = Number(item.reliquary?.level) - 1;
    const rarity = Number(flat.rankLevel);
    const [mainKey, prop] = readProperty(flat.reliquaryMainstat?.mainPropId);
    const shown = Number(flat.reliquaryMainstat?.statValue);
    const setId = Number(flat.setId || /^UI_RelicIcon_(\d+)_/.exec(flat.icon || '')?.[1]);
    const set = catalog.sets[setId] || '套装 ' + (Number.isFinite(setId) ? setId : '未提供');
    if (!validInt(level, 0, 20) || !allowed.includes(mainKey) || !Number.isFinite(shown) || shown <= 0) {
      throw Error(label + '的主属性资料不完整。');
    }
    const precise = rarity === 5 ? affixValue(mainKey, catalog.mainStats[level + 1]?.[prop]) : NaN;
    const mainValue = roundedMatch(mainKey, precise, shown) ? round(precise) : shown;
    const flatSubs = flat.reliquarySubstats || [];
    if (!Array.isArray(flatSubs) || flatSubs.length > 4 || rarity === 5 && flatSubs.length < (level < 4 ? 3 : 4)) throw Error(label + '的副属性资料不完整。');
    const ids = item.reliquary?.appendPropIdList;
    const tiers = rarity === 5 ? sumTiers(ids) : null;
    const subs = {};
    for (const entry of flatSubs) {
      const [sub] = readProperty(entry.appendPropId);
      const value = Number(entry.statValue);
      if (!Object.hasOwn(E.ROLLS, sub) || sub === mainKey || Object.hasOwn(subs, sub) || !Number.isFinite(value) || value <= 0) {
        throw Error(label + '的副属性资料不完整。');
      }
      subs[sub] = value;
    }
    const preciseSubs = tiers && Object.keys(tiers).length === Object.keys(subs).length &&
      Object.entries(subs).every(([sub, value]) => roundedMatch(sub, tiers[sub], value));
    const initial = preciseSubs ? ids.length - Math.floor(level / 4) : null;
    return {
      slot: key, label, level, rarity, set, setId, main: { key: mainKey, value: mainValue },
      subs: preciseSubs ? tiers : subs, initial: [3, 4].includes(initial) ? initial : null,
      approximate: mainValue !== round(precise) || (!preciseSubs && flatSubs.length > 0),
    };
  }

  function avatarData(avatar) {
    const id = Number(avatar.avatarId);
    if ([10000005, 10000007].includes(id)) {
      const depot = Number(avatar.skillDepotId);
      const element = travelerElements[depot % 100];
      return { character: E.character('旅行者·' + element), gender: id === 10000005 ? 'male' : 'female', metadata: catalog.characters[`${id}-${depot}`] };
    }
    return { character: D.characters.find(c => c.id === id), metadata: catalog.characters[id] };
  }

  function propLevel(avatar, id) {
    const property = avatar.propMap?.[String(id)];
    return Number(property?.val ?? property?.ival ?? property);
  }

  function gameLevel(level, promote) {
    const threshold = [20, 40, 50, 60, 70, 80].indexOf(level);
    return threshold >= 0 && promote > threshold ? level + '+' : String(level);
  }

  function baseStats(character, level, promote, metadata) {
    const label = gameLevel(level, promote);
    // The calculator's verified base stats are used whenever it has this exact level and ascension.
    const lastThreshold = [20, 40, 50, 60, 70, 80].findIndex(n => level <= n);
    const knownAscension = lastThreshold < 0 ? 6 : lastThreshold + (label.endsWith('+') ? 1 : 0);
    if (promote === knownAscension && character.stats?.details?.[label]) return { label };
    const [, base, curves, promotions] = metadata || [];
    const growth = promotions?.[promote];
    if (!growth || !base || !curves) throw Error('缺少这个角色等级和突破阶段的基础属性。');
    const result = {};
    for (const [id, key] of [[1, 'hpBase'], [4, 'atkBase'], [7, 'defBase']]) {
      const value = base[id] * catalog.curves[curves[id]]?.[level - 1] + (growth[id] || 0);
      if (!Number.isFinite(value) || value <= 0) throw Error('缺少这个角色等级和突破阶段的基础属性。');
      result[key] = round(value);
    }
    for (const [id, value] of Object.entries(growth)) {
      const key = properties.get(Number(id));
      if (key && value) result[key] = round(affixValue(key, value));
    }
    return { label, base: { character: character.key, level: label, stats: result } };
  }

  function readWeapon(item, character) {
    // Both the catalog and Showcase JSON can use numbers or decimal strings.
    const id = typeof item?.itemId === 'number' ? String(item.itemId) : item?.itemId;
    const weapon = D.weapons.find(w => String(w.id) === id && w.type === character.weapon);
    if (!weapon) throw Error('这把武器还没有对应的计算数据。');
    const level = Number(item.weapon?.level);
    const maxLevel = weapon.maxLevel || 90;
    const refine = Object.values(item.weapon?.affixMap || {})[0];
    const refinement = refine === undefined ? 1 : Number(refine) + 1;
    if (!validInt(level, 1, maxLevel) || !validInt(refinement, 1, 5)) throw Error('武器等级或精炼资料不完整。');
    const result = { name: weapon.name, level, refinement };
    if (level === maxLevel) return result;
    const promote = Number(item.weapon.promoteLevel ?? 0);
    const [raw, curves, increases] = catalog.weapons[weapon.id] || [];
    const base = raw?.[4] * catalog.curves[curves?.[4]]?.[level - 1] + increases?.[promote];
    const bonusId = raw && Object.keys(raw).map(Number).find(id => id !== 4);
    const bonusKey = properties.get(bonusId);
    const bonus = bonusId ? affixValue(bonusKey, raw[bonusId] * catalog.curves[curves?.[bonusId]]?.[level - 1]) : 0;
    if (!(base > 0) || !Number.isFinite(bonus) || bonusId && !bonusKey) throw Error('缺少这把武器未满级时的属性。');
    result.stats = { name: weapon.name, level, base: round(base), bonus: round(bonus) };
    return result;
  }

  function snapshotPanel(props) {
    const attributes = [[2000, 'hp', 1], [2001, 'atk', 1], [2002, 'def', 1], [28, 'mastery', 1], [20, 'cpct', 100], [22, 'cdmg', 100], [23, 'recharge', 100]];
    return Object.fromEntries(attributes.filter(([id]) => Number.isFinite(props?.[id])).map(([id, key, unit]) => [key, round(props[id] * unit)]));
  }

  function decodeAvatar(avatar) {
    const { character, gender, metadata } = avatarData(avatar);
    const equipment = Array.isArray(avatar.equipList) ? avatar.equipList.filter(item => item?.flat) : [];
    const issues = [];
    const level = propLevel(avatar, 4001);
    const promote = propLevel(avatar, 1002);
    const cons = avatar.talentIdList === undefined ? 0 : avatar.talentIdList?.length;
    const talents = Object.fromEntries(['a', 'e', 'q'].map((key, index) => [key, Number(avatar.skillLevelMap?.[metadata?.[0]?.[index]])]));
    let base;
    let weapon;
    let input;
    if (!character) issues.push(`角色 ${Number(avatar.avatarId) || '未知'} 尚未收录。`);
    else {
      if (!validInt(level, 1, 100) || !validInt(promote, 0, 6)) issues.push('角色等级或突破阶段资料不完整。');
      else try { base = baseStats(character, level, promote, metadata); } catch (error) { issues.push(error.message); }
      if (!validInt(cons, 0, 6) || Object.values(talents).some(value => !validInt(value, 1, 10))) issues.push('命座或培养天赋等级资料不完整。');
      try { weapon = readWeapon(equipment.find(item => item.flat.itemType === 'ITEM_WEAPON'), character); }
      catch (error) { issues.push(error.message); }
    }
    const pieces = [];
    for (const slot of slots) {
      const items = equipment.filter(item => item.flat.itemType === 'ITEM_RELIQUARY' && item.flat.equipType === slot[1]);
      if (items.length > 1) issues.push(slot[2] + '重复。');
      if (items.length !== 1) continue;
      try { pieces.push(readPiece(items[0], slot)); } catch (error) { issues.push(error.message); }
    }
    const gear = gearInput(pieces, issues);
    if (!issues.length) {
      input = { character: character.key, level: base.label, cons, talents, weapon: weapon.name, refine: weapon.refinement,
        ...gear, equippedCharacter: base.base, equippedWeapon: weapon.stats, ...(gender ? { travelerGender: gender } : {}) };
    }
    return { name: character?.key || '未收录角色', gender, level, cons, talents, weapon, pieces, panel: snapshotPanel(avatar.fightPropMap), issues, input,
      support: base && weapon && validInt(cons,0,6) && Object.values(talents).every(v=>validInt(v,1,10))
        ? {level:base.label,equippedCharacter:base.base,cons,talents} : null };
  }

  function gearInput(pieces, issues) {
    if (pieces.length !== 5 || pieces.some(piece => piece.rarity !== 5)) issues.push('载入伤害计算需要五件五星圣遗物。');
    const setCounts = new Map();
    for (const piece of pieces) setCounts.set(piece.set, (setCounts.get(piece.set) || 0) + 1);
    const sets = [...setCounts].filter(([, count]) => count >= 2).map(([name, count]) => ({ name, count: count >= 4 ? 4 : 2 }));
    if (sets.some(set => !D.artifacts.some(artifact => artifact.name === set.name && artifact.maxRarity === 5))) issues.push('这套圣遗物的套装增益尚未收录。');
    if (!issues.length) {
      const totals = zeroStats();
      for (const piece of pieces) {
        totals[piece.main.key] += piece.main.value;
        for (const [key, value] of Object.entries(piece.subs)) totals[key] += value;
      }
      const mains = Object.fromEntries(pieces.slice(2).map(piece => [piece.slot, piece.main.key]));
      const setChoice = sets[0]?.count === 4 ? sets[0].name : sets.length ? 'two' : 'none';
      return { mains, sets, setChoice, artifactStarts: pieces.map(piece => piece.initial || 4),
        artifactPanel: Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, round(value)])) };
    }
  }

  function decode(payload, expectedUid) {
    const uid = String(expectedUid || payload?.uid || '');
    if (!uidPattern.test(uid) || payload?.uid !== undefined && String(payload.uid) !== uid) throw Error('公开面板的 UID 无效或与本次查询不符。');
    const avatars = Array.isArray(payload?.avatarInfoList) ? payload.avatarInfoList.filter(avatar => avatar && Number(avatar.avatarId)>0) : [];
    if (!avatars.length) throw Error('未返回角色详情。请在游戏名片中添加展示角色并打开「显示角色详情」，稍后再查。');
    return { uid, fetchedAt: Number(payload.fetchedAt) || Date.now(), avatars: avatars.slice(0, 12).map(decodeAvatar) };
  }

  function zeroStats() {
    return Object.fromEntries(Object.keys(E.artifactMainStats({})).map(key => [key, 0]));
  }

  function currentMainStats(config) {
    const pieces = config.profileEquipment?.pieces;
    if (config.panelMode !== 'artifacts' || !Array.isArray(pieces) || pieces.length !== 5) return E.artifactMainStats(config.mains);
    const totals = zeroStats();
    for (const [index, [slot, , , allowed]] of slots.entries()) {
      const { key, value } = pieces[index]?.main || {};
      if (!allowed.includes(key) || index >= 2 && config.mains[slot] !== key || !Number.isFinite(value) || value < 0) return E.artifactMainStats(config.mains);
      totals[key] = round(totals[key] + value);
    }
    return totals;
  }

  function configFor(profile, avatar, active) {
    if (!avatar.input) throw Error('此展示仅可保存查阅。');
    const base = avatar.input.character === active.character ? active : { ...E.defaultConfig(avatar.input.character), ...(active.enemy?{enemy:active.enemy}:{}), supportPanelMode: 'base' };
    const config = { ...base, ...avatar.input, metricRevision: 1, panelMode: 'artifacts', artifactInputSource: source,
      panelExtra: { atkPct: avatar.input.artifactPanel.atkPct },
      profileEquipment: { uid: profile.uid, fetchedAt: profile.fetchedAt, pieces: avatar.pieces, panel: avatar.panel } };
    delete config.artifactPrecision;
    config.disabledBuffs = (config.disabledBuffs || []).filter(id => !id.startsWith('weapon:') && !id.startsWith('set:'));
    return config;
  }

  function entryFor(profile, avatar, active, normalize) {
    const config = avatar.input ? normalize(configFor(profile,avatar,active)) : null;
    const preview = config ? null : { uid:profile.uid, name:avatar.name, travelerGender:avatar.gender,
      weapon:avatar.weapon, pieces:avatar.pieces, panel:avatar.panel, support:avatar.support };
    return { name:avatar.name+' · UID '+profile.uid, config, preview };
  }

  // Ignore fetch times, temporary display stats, and the team active during a single save.
  function signature(record) {
    const c=record.config, meta=c?.profileEquipment||record.preview;
    if (!meta?.uid || (c && c.artifactInputSource!==source)) return null;
    return JSON.stringify([meta.uid,c?.character||meta.name,c?.travelerGender||meta.travelerGender,
      c?.level,c?.cons,c?.talents,c?.weapon,c?.refine,c?.equippedWeapon,c?.equippedCharacter,
      meta.weapon,meta.support,meta.pieces,c?.artifactPanel]);
  }

  function saveBatch(storage,profile,indices,normalize) {
    const existing=new Set(records(storage).map(signature).filter(Boolean));
    const result={saved:0,duplicates:0,previews:0,failed:[]};
    for(const index of indices){
      const avatar=profile.avatars[index];
      if(!avatar)continue;
      try{
        const row=entryFor(profile,avatar,{},normalize),key=signature(row);
        if(key&&existing.has(key)){result.duplicates++;continue;}
        save(storage,row.name,row.config,row.preview);
        if(key)existing.add(key);
        result.saved++;
        if(row.preview)result.previews++;
      }catch(error){
        result.failed.push({name:avatar.name,error});
      }
    }
    return result;
  }

  function alreadySaved(storage,row){
    const key=signature(row);
    return !!key && records(storage).some(saved=>signature(saved)===key);
  }

  function defaultMember(key) {
    return key?{character:key,cons:0,weapon:'',refine:1,talents:{a:key==='瓦列里'?10:1,e:10,q:10},panel:{},premod:{},set:'none',stacks:'',resources:'',weaponStacks:0,projectionCasts:1,projectionTimingVerified:false,uptime:100,mode:key==='申鹤'?'tap':key==='哥伦比娅'?'lunarCharged':key==='奥黛塔'?'stellarConduct':key==='米提亚'?'steady':'',element:'',castE:false,castQ:false,characterActive:false,weaponActive:false,setActive:false,homework:false,manualVerified:false}:{};
  }

  function teamMember(record,team,slot,normalize) {
    const v=record.preview;
    if(!record.config&&!v?.support)throw Error('此档案缺少角色、武器或天赋资料，请重新查询 UID。');
    const saved=normalize(record.config||{...E.defaultConfig(v.name),...v.support,character:v.name,
      weapon:v.weapon.name,refine:v.weapon.refinement,equippedWeapon:v.weapon.stats,travelerGender:v.travelerGender});
    const key=saved.character,model=E.character(key);
    const taken=[team.character,...team.teammates.map((t,i)=>i===slot?null:t?.character)].filter(Boolean);
    if(taken.some(name=>E.character(name)?.id===model.id))throw Error('队伍中已有该角色，不能重复加入。');
    if(saved.weapon==='custom')throw Error('队友暂不支持自定义武器，请选择其他配装。');
    if(saved.weapon)E.getWeapon(saved,model);
    const mate=defaultMember(key);
    for(const k of ['level','cons','talents','weapon','refine','travelerGender','equippedCharacter','equippedWeapon']){
      if(saved[k]!=null)mate[k]=JSON.parse(JSON.stringify(saved[k]));
    }
    const set=record.config?saved.sets.find(s=>s.count>=4)?.name:
      v.pieces.map(p=>p.set).find(name=>v.pieces.filter(p=>p.set===name).length>=4);
    if(set&&D.artifacts.some(a=>a.name===set))mate.set=set;
    // A combat screenshot may include party buffs. Only carry over resident stats.
    let notice='',values;
    if(team.supportPanelMode==='combat')notice='请填写该队友的实战面板。';
    else if(!record.config)notice='档案装备不完整，请核对套装并补填常驻属性。';
    else if(saved.panelMode==='artifacts'){
      try{values=E.outOfCombatPanel(saved,{}, {mode:'artifacts',stats:saved.artifactPanel});}
      catch{notice='请补填队友的单人常驻属性。';}
    }else values=saved.panel;
    for(const k of ['atk','hp','def','cpct','mastery','recharge']){
      const n=values?.[k];
      if((typeof n==='number'||typeof n==='string'&&n.trim())&&Number.isFinite(+n))mate.panel[k]=+Number(n).toFixed(4);
    }
    return {mate,notice};
  }

  function recordUid(record) {
    const id = String(record.preview?.uid || record.config?.profileEquipment?.uid || '');
    if(uidPattern.test(id))return id;
    return String(record.name||'').match(/\bUID\s+([1-9]\d{8,9})\s*$/i)?.[1] || '';
  }

  function recoveryIssue(record) {
    const v=record?.preview;
    if(!v||!E.character(v.name))return '角色资料不完整';
    if(!Array.isArray(v.pieces)||v.pieces.length!==5||v.pieces.some(p=>p.rarity!==5))return '缺少完整的五件五星圣遗物';
    for(const [i,p] of v.pieces.entries()){
      if(p.slot!==slots[i][0]||!slots[i][3].includes(p.main?.key)||!Number.isFinite(p.main.value)||p.main.value<=0||
        !p.subs||Object.entries(p.subs).some(([k,n])=>!Object.hasOwn(E.ROLLS,k)||!Number.isFinite(n)||n<0))return '圣遗物数据不完整';
    }
    const issues=[];
    gearInput(v.pieces,issues);
    return issues[0]||'';
  }

  function recoverConfig(record,fields,normalize) {
    const problem=recoveryIssue(record);
    if(problem)throw Error(problem);
    const v=record.preview, model=E.character(v.name);
    const cons=Number(fields.cons),refine=Number(fields.refine),level=String(fields.level);
    const talents=Object.fromEntries(['a','e','q'].map(k=>[k,Number(fields[k])]));
    if(!Object.hasOwn(model.stats.details,level)||fields.cons===''||fields.cons==null||!validInt(cons,0,6)||
       !validInt(refine,1,5)||Object.values(talents).some(n=>!validInt(n,1,10)))throw Error('请补全角色等级、命座、精炼和培养天赋。');
    const w=D.weapons.find(item=>item.name===fields.weapon&&item.type===model.weapon);
    if(!w)throw Error('请选择角色可装备的武器。');
    const equippedWeapon=v.weapon?.name===w.name?v.weapon.stats:undefined;
    const input={character:v.name,level,cons,refine,talents,weapon:w.name,equippedWeapon,
      ...gearInput(v.pieces,[]),...(v.travelerGender?{travelerGender:v.travelerGender}:{})};
    return normalize(configFor({uid:recordUid(record),fetchedAt:record.savedAt},{...v,input},{}));
  }

  function partyFor(rows,normalize){
    if(!Array.isArray(rows)||!rows.length||rows.length>4)throw Error('请选择 1 至 4 名角色。');
    if(rows.some(r=>!r))throw Error('有档案已被移除，请重新选择。');
    if(!rows[0].config)throw Error('主C需要完整档案，请先补全资料。');
    // A single ordinary load still restores the original team. Multi-select starts a new party.
    const next=normalize(JSON.parse(JSON.stringify(rows[0].config)));
    next.teammates=[];next.team={};next.teamRows=[];next.contributors=[];next.disabledTeamEffects=[];
    next.supportPanelMode='base';next.supportMode='full';
    delete next.axisSettings;delete next.singleTeamState;delete next.singleTeamStateEnabled;
    for(const row of next.rotation||[]){delete row.teamState;delete row.teamStateEnabled;}
    const warnings=[];
    for(const row of rows.slice(1)){
      const {mate,notice}=teamMember(row,next,next.teammates.length,normalize);
      next.teammates.push(mate);
      if(notice)warnings.push(mate.character+'需核对面板');
    }
    return {config:next,warnings};
  }

  function records(storage) {
    const list = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(recordPrefix)) continue;
      try {
        const record = JSON.parse(storage.getItem(key));
        if (record?.id === key.slice(recordPrefix.length)) list.push(record);
      } catch { /* Ignore a corrupt local entry. */ }
    }
    return list.sort((a, b) => b.savedAt - a.savedAt);
  }

  function save(storage, name, config, preview, savedAt = Date.now()) {
    const id = Array.from(global.crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');
    const record = { id, name: String(name || config?.character || preview?.name || '角色配置').trim().slice(0, 80), savedAt, config, preview };
    storage.setItem(recordPrefix + id, JSON.stringify(record));
    return record;
  }

  function remove(storage, id) { storage.removeItem(recordPrefix + id); }

  global.GProfiles = { archiveSchema, uidPattern, source, slots, isPercent, decode, currentMainStats, configFor, records, save, remove, entryFor, saveBatch, alreadySaved, defaultMember, teamMember, recordUid, recoveryIssue, recoverConfig, partyFor };
})(globalThis);
