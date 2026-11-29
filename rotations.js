/* Single-target rotation presets. Timing uses 60 Hz hitmarks, with no hitlag or enemy movement. */
(function(g){
  'use strict';
  const E=g.GEngine,F=g.GCharacterFixes,R=g.GRULES;
  const clamp=(value,min,max,fallback)=>value===''||value==null||!Number.isFinite(Number(value))?fallback:Math.max(min,Math.min(max,Number(value)));
  const sec=n=>Math.round(n*60);
  const sandBomb=F.add('桑多涅','Q轰炸（单段）',({talent},d)=>d(talent.q['轰炸伤害2'][0],'q'),{axisOnly:true});
  const zibaiNormal=F.add('兹白','月转时隙普攻（逐段）',({talent,calc,attr},d)=>F.sum([
    talent.e['月转时隙一段伤害'],talent.e['月转时隙二段伤害'],...talent.e['月转时隙三段伤害2'],talent.e['月转时隙四段伤害']
  ].map(pct=>d.basic(pct*calc(attr.def)/100,'a'))),{axisOnly:true});
  const skirkNormals=R['丝柯克'].details.findIndex(d=>d.metricKey==='skirk-n5');
  const skirkCharged=F.add('丝柯克','七相一闪重击（单段）',({talent},d)=>d(talent.e['重击伤害2'][0],'a2'),{axisOnly:true});
  const normalNames=['N1','N2','N3第一段','N3第二段','N4第一段','N4第二段','N5'];
  const normalFrames=[12,23,44,56,75,91,122];
  const sweepIntervals=[24,18,25,15,18,24,18,18,22,18,18,24,18,18,24,18,18,24,18,18,24,18,18,24];
  const timedHit=(index,axisFrame,axisStep,axisName,extra={})=>({index,count:1,reaction:'native',coverage:100,params:{},axisFrame,axisStep,axisName,...extra});
  function make(id,title,entries,axis,extra={}){
    entries.sort((a,b)=>a.axisFrame-b.axisFrame);
    return {id:'axis-'+id,title:'一轮总伤 · '+title,sourceIndex:entries[0].index,entries,axis,...extra};
  }

  function skirk(config,variant){
    const cons=Number(config.cons)||0,mixed=variant==='hybrid',burst=variant!=='field';
    const settings=g.GMetrics.settings(config),o=config.axisSettings||{};
    const openingRifts=Math.round(clamp(o.skirkOpeningRifts,cons>=2?0:1,3,3));
    const fieldRifts=Math.round(clamp(o.skirkFieldRifts,1,3,3));
    const chains=mixed?Math.round(clamp(o.skirkHybridChains,1,3,3)):4;
    const holdAt=mixed?-492:0,qAt=mixed?0:19,tapAt=mixed?102:0;
    const available=45+(cons>=2?10:0)+8*openingRifts;
    const extraCap=cons>=2?22:12;
    const hits=[];
    let stacks=0,firstE=burst?holdAt:tapAt,stackExpires=-Infinity;
    const takeRifts=(at,n,step)=>{
      if(cons>=1)for(let i=1;i<=n;i++)hits.push(timedHit(4,at+3,step,'C1裂隙晶刃 '+i));
      if(cons>=6&&n){stacks=Math.min(3,stacks+n);stackExpires=at+sec(15);}
    };
    const normal=(at,from,to,step)=>{
      for(let i=from;i<to;i++){
        const frame=at+normalFrames[i];
        hits.push(timedHit(skirkNormals,frame,step,normalNames[i],{hitIndex:i,axisKind:'a',fieldHit:true}));
        if(cons>=6&&[2,6].includes(i)&&stacks>0&&frame<stackExpires){
          stacks--;
          for(let j=0;j<3;j++)hits.push(timedHit(6,frame+3*(j+1),step,'C6普攻协同 '+(j+1),{hitIndex:j,axisKind:'a',fieldHit:true}));
        }
      }
    };
    if(burst){
      takeRifts(holdAt+18,openingRifts,'长E吸裂隙');
      for(const [i,offset] of [109,111,114,125,135,158].entries())hits.push(timedHit(3,qAt+offset,'Q灭',i<5?'斩击 '+(i+1):'末段',{hitIndex:i,axisKind:'q'}));
      if(stacks&&qAt<stackExpires){for(let i=0;i<stacks;i++)hits.push(timedHit(5,qAt+12,'Q灭','C6协同 '+(i+1),{axisKind:'q'}));stacks=0;}
    }
    let specialAt=Infinity,firstNormal=tapAt+21;
    if(mixed){
      const chargeAt=tapAt+21;
      takeRifts(chargeAt+28,fieldRifts,'点E → 重击吸裂隙');
      for(const [i,offset] of [28,37,46].entries())hits.push(timedHit(skirkCharged,chargeAt+offset,'点E → 重击吸裂隙','重击 '+(i+1)));
      firstNormal=chargeAt+54;
      for(let chain=0;chain<chains;chain++)normal(firstNormal+chain*148,0,7,'第'+(chain+1)+'套普攻');
    }else if(!burst){
      // N5Q at C0/1; N2Q at C2+. A full N5 uses seven hits.
      const early=cons>=2,openingHits=early?2:7;
      normal(firstNormal,0,openingHits,early?'开场 N1–N2':'第1套普攻');
      specialAt=firstNormal+(early?42:132);
      takeRifts(specialAt,fieldRifts,'Q尽吸裂隙');
      for(let chain=0;chain<(early?chains:chains-1);chain++)normal(specialAt+39+chain*148,0,7,'第'+(chain+(early?1:2))+'套普攻');
    }
    const fieldEnds=tapAt+19+Math.min(754,sec((45+(cons>=2?10:0)+8*fieldRifts)/7+.3*fieldRifts));
    const weaponAuto=settings.weaponMode==='full'||settings.states.azureSkillActive===true;
    const normalAuto=settings.artifactMode==='full'||settings.states.finaleNormalActive===true;
    const burstAuto=settings.artifactMode==='full'||settings.states.finaleBurstActive===true;
    // Deep Galleries locks the other window on hit; Wither has ten charges and a six-frame ICD.
    let lastNormal=-Infinity,lastBurst=-Infinity,witherLeft=10,lastWither=-Infinity;
    const sorted=hits.filter(h=>!h.fieldHit||h.axisFrame<fieldEnds).sort((a,b)=>a.axisFrame-b.axisFrame);
    for(const hit of sorted){
      const at=hit.axisFrame,afterQ=at>=specialAt+39;
      const lastE=mixed&&at>=tapAt?tapAt:firstE;
      const wither=hit.axisKind==='a'&&afterQ&&settings.skirkWitherActive!==false&&witherLeft>0&&at<specialAt+sec(12.5)&&at-lastWither>=6;
      if(wither){witherLeft--;lastWither=at;}
      hit.params={skirkSerpent:available,skirkEffectiveExtra:Math.max(0,Math.min(extraCap,available-50)),
        skirkRifts:fieldRifts,skirkSpecialQActive:afterQ,skirkC2AttackActive:afterQ&&cons>=2,cons_2:afterQ,
        skirkWitherActive:wither,azureSkillActive:weaponAuto&&at>=lastE&&at<lastE+sec(12),
        finaleNormalActive:normalAuto&&at>=lastBurst+sec(6),finaleBurstActive:burstAuto&&at>=lastNormal+sec(6)};
      if(hit.axisKind==='a')lastNormal=at;
      if(hit.axisKind==='q')lastBurst=at;
    }
    const title=mixed?'大招接站场':burst?'大招速切':'站场普攻';
    const sequence=mixed?'提前长E → Q灭 → 点E → 重击 → '+chains+'套N1–N5':burst?'长E → Q灭（六段本体）':cons>=2?'点E → N2 → Q尽 → 四套N1–N5':'点E → N5 → Q尽 → 三套N1–N5';
    return make('skirk-'+variant,title,sorted,{sequence,normals:variant!=='burst',
      note:(mixed?'长E提前8.2秒准备，补新裂隙后由重击吸收；同一轮不再施放Q尽。':burst?'Q灭采用长E实际吸收数；另计符合命座的裂隙晶刃和协同。':'Q尽吸收新裂隙，本身没有独立爆发命中。')+(sorted.length<hits.length?' 实际狡谋提前耗尽，表中只统计仍在站场强化期的命中。':'')});
  }

  function sandrone(config){
    const cons=Number(config.cons)||0,rounds=cons>=1?2:3,beams=cons>=1?6:3;
    const settings=g.GMetrics.settings(config),o=config.axisSettings||{};
    const preTactics=Math.round(clamp(o.sandroneOpeningTactics,0,10,0));
    const qAfter=Math.round(clamp(o.sandroneBurstAfter,1,rounds,1));
    const weaponAuto=settings.weaponMode==='full'||Number(settings.states.transcendenceStacks)>0;
    const hits=[];
    let time=0;
    const decoding=[];
    const emit=(index,at,step,name,params={},extra={})=>hits.push(timedHit(index,at,step,name,{params:{sandroneDecodingActive:false,sandroneBeamC2Stacks:0,...params},...extra}));
    for(let round=1;round<=rounds;round++){
      const step='第'+round+'次重击',start=time+(round===1?43:18),end=start+beams*60;
      decoding.push([start,end]);
      for(let at=start,i=0;at<=end;at+=sweepIntervals[i%sweepIntervals.length],i++)emit(0,at,step,'扫射 '+(i+1),{sandroneDecodingActive:true},{axisCharge:true});
      for(let j=1;j<=beams;j++){
        const at=start+j*60,params={sandroneDecodingActive:true,sandroneBeamC2Stacks:cons>=2?Math.min(3,j):0};
        emit(1,at,step,'冷凝射线 '+j,params);
        if(cons>=6&&j>=3)emit(7,at+3,step,'C6追加射线 '+(j-2),{...params,sandroneC6ExtraHits:1});
      }
      const e=end+1,eStep='第'+round+'次战技';
      emit(2,e+34,eStep,'第一枚棱晶弹');
      emit(3,e+34,eStep,'第二枚棱晶弹',{sandronePrismPowerOver50:true});
      time=e+46;
      if(round===qAfter){
        const q=time;
        for(const [j,offset] of [123,135,147].entries())emit(sandBomb,q+offset,'元素爆发','冰伤轰炸 '+(j+1));
        emit(5,q+177,'元素爆发','聚能光束',{sandroneTactics:Math.min(10,preTactics+round*10)});
        time=q+128;
      }
    }
    if(cons>=4){
      let ready=-Infinity;
      for(const hit of hits.filter(h=>[1,3,5,7].includes(h.index)).sort((a,b)=>a.axisFrame-b.axisFrame)){
        if(hit.axisFrame<ready)continue;
        ready=hit.axisFrame+sec(4);
        emit(6,hit.axisFrame+15,hit.axisStep,'C4追加星超导',{sandroneC4Available:true});
      }
    }
    let lastTrigger=-Infinity,stacks=0;
    for(const hit of hits.sort((a,b)=>a.axisFrame-b.axisFrame)){
      const at=hit.axisFrame;
      if(at-lastTrigger>=sec(5))stacks=0;
      hit.params.transcendenceStacks=weaponAuto?stacks:0;
      hit.params.sandroneDecodingActive=decoding.some(([start,end])=>at>=start&&at<=end);
      if(hit.axisCharge&&at-lastTrigger>=12){stacks=Math.min(3,stacks+1);lastTrigger=at;}
    }
    return make('sandrone','站场星超导',hits,{sequence:rounds+'轮「重击 → E」，第'+qAfter+'次E后放Q',normals:true,
      note:'每轮重击发射'+beams+'次冷凝射线；逐段统计普通扫射、两枚棱晶弹和四段大招。初始解算功率按0。'},
      {reaction:'stellarConduct',mode:'sc'});
  }

  function zibai(config,burst){
    const cons=Number(config.cons)||0,settings=g.GMetrics.settings(config);
    const hits=[];
    const moonfallRefresh=config.axisSettings?.zibaiMoonfallRefresh!==false;
    let start=28,stride=0,latestStride=-Infinity,spent=70,radiance=cons>=1?100:0;
    let resourceFrame=12,lastNA=-Infinity,lastMoon=-Infinity;
    const syncRadiance=frame=>{
      const ticks=Math.floor((frame-resourceFrame)/6);
      radiance=Math.min(100,radiance+ticks);
      resourceFrame+=ticks*6;
    };
    const lunar=frame=>{if(frame-lastMoon>=240){radiance=Math.min(100,radiance+35);lastMoon=frame;}};
    const na=(frame,first=false)=>{
      syncRadiance(frame);
      if(frame-lastNA>=30){radiance=Math.min(100,radiance+5);lastNA=frame;}
      if(first)lunar(frame);
    };
    const add=(index,at,step,name,extra={})=>{
      const input=settings.ownBuffMode==='custom'?settings.states:{};
      hits.push(timedHit(index,at,step,name,{...extra,params:{zibaiShiftActive:true,zibaiC6Active:cons>=6&&at<latestStride+180&&input.zibaiC6Active!==false,
        zibaiRadianceSpent:spent,zibaiMoonfallActive:(moonfallRefresh||at<258)&&input.zibaiMoonfallActive!==false,...(extra.params||{})}}));
    };
    const steed=at=>{
      syncRadiance(at);
      if(radiance<70){at+=(70-radiance)*6;syncRadiance(at);}
      spent=cons>=6?radiance:70;
      radiance-=spent;
      stride++;
      const step='第'+stride+'次灵驹飞踏';
      latestStride=at;
      lastMoon=-Infinity;
      const params={zibaiShiftActive:stride<(cons>=1?5:4)};
      add(2,at+30,step,'第一段岩伤',{params});
      add(3,at+34,step,'第二段月结晶',{metricEvent:stride===1?'zibai-first':'zibai-later',params});
      if(params.zibaiShiftActive){syncRadiance(at+30);lunar(at+30);}
      return at+45;
    };
    if(cons>=1)start=steed(start);
    for(let i=0;i<4;i++){
      const step='第'+(i+1)+'套普攻';
      for(const [j,offset] of [11,30,53,63,103].entries()){
        na(start+offset,j===0);
        add(zibaiNormal,start+offset,step,['N1','N2','N3第一段','N3第二段','N4'][j],{hitIndex:j});
      }
      const c4=cons>=4&&stride>0;
      add(1,start+103,step,'N4额外月结晶',{metricEvent:c4?'zibai-n4-enhanced':'zibai-n4-normal',...(c4?{resourceReset:['兹白当前C4月涣华']}:{})});
      start=steed(start+120);
      if(burst&&i===0){
        na(start+11,true);
        add(zibaiNormal,start+11,'N1 → Q','N1',{hitIndex:0});
        add(4,start+18+95,'N1 → Q','Q第一段岩伤');
        add(5,start+18+95,'N1 → Q','Q第二段月结晶');
        start+=125;
      }
    }
    return make(burst?'zibai-q':'zibai',burst?'四套4A接飞踏＋Q':'四套4A接飞踏',hits,
      {sequence:(cons>=1?'EE → ':'E → ')+(burst?'N1–N4 → E → N1Q → 三套「N1–N4 → E」':'四套「N1–N4 → E」'),normals:true,needsHydro:true,
        note:'按满辉、有持续水附着和月笼结算。飞踏耗用时隙浮光，'+(moonfallRefresh?'预设月笼共鸣及时刷新太阴降。':'太阴降仅按开场的4秒生效。')},
      {reaction:'lunarCrystallize',needsMoonsign2:true});
  }

  function definitions(config){
    if(config.character==='丝柯克')return ['burst','hybrid','field'].map(variant=>skirk(config,variant)).filter(Boolean);
    if(config.character==='桑多涅')return [sandrone(config)];
    if(config.character==='兹白')return [zibai(config,false),zibai(config,true)];
    return [];
  }

  const setDurations={'昔日宗室之仪':12,'千岩牢固':3,'教官':8,'翠绿之影':10,'深林的记忆':8,'悠古的磐岩':10,
    '烬城勇者绘卷':15,'纺月的夜歌':8,'穹境示现之夜':4,'炉火融炼之心':12};
  const weaponDurations={'讨龙英杰谭':10,'苍古自由之誓':12,'终末嗟叹之诗':12,'松籁响起之时':12,
    '圣显之钥':20,'岩峰巡歌':15,'白辰之环':6,'狼的末路':12,'原木刀':12,'森林王器':12,'贯月矢':12,'漩流颂歌':10,'霜结的誓金枝':6};
  const persistentSkill={'爱可菲':20,'芙宁娜':30,'奥黛塔':20,'钟离':20,'哥伦比娅':20};
  const refreshSets=['千岩牢固','深林的记忆','烬城勇者绘卷','纺月的夜歌','穹境示现之夜','炉火融炼之心'];
  const characterDurations={
    '班尼特':{q:12},'芙宁娜':{q:18},'莫娜':{q:5},'枫原万叶':{skill:8,q:8},'砂糖':{skill:8},'九条裟罗':{skill:6},
    '云堇':{q:12,flat:12},'钟离':{e:20},'希诺宁':{e:15},'茜特菈莉':{e:20},'伊安珊':{q:12},
    '爱可菲':{skill:15,shred:12},'沃雅妮莎':{flat:30},'奥黛塔':{e:20,q:20,hua:20},
    '叶洛亚':{skill:20,q:20,flat:20},'莉奈娅':{flat:10},'哥伦比娅':{q:20},'菈乌玛':{q:20,flat:20},
    '罗莎莉亚':{q:10},'五郎':{skill:10,q:12},'珐露珊':{q:12,flat:12},'夜兰':{q:15,e:25}
  };
  function relativeTiming(config,metric,i){
    const t=config.teammates?.[i]||{},o=config.axisSettings?.teammates?.[i]||{};
    const offset=(i-2)*2-1;
    const relative=(value,fallback)=>clamp(value,-30,30,fallback);
    const e=relative(o.e,offset-.7),q=relative(o.q,offset),switchAt=i===2?-.2:offset+1;
    const recipient=(config.teammates||[]).findIndex(x=>x.character&&x.character===t.buffTarget);
    const weapon=relative(o.weapon,t.weapon==='讨龙英杰谭'?(recipient>=0?(recipient-2)*2-1.7:-.2):Math.max(e,q));
    const set=relative(o.set,t.set==='昔日宗室之仪'?q:t.set==='千岩牢固'||t.set==='深林的记忆'?e:Math.max(e,q));
    const shenhe=o.shenhe==='tap'||o.shenhe==='hold'?o.shenhe:metric.axis.normals?'hold':'tap';
    const duration=(key,fallback)=>clamp(o[key],0,60,fallback);
    const refreshable=refreshSets.includes(t.set);
    const defaultRefresh=refreshable&&['千岩牢固','深林的记忆','纺月的夜歌','炉火融炼之心'].includes(t.set)?persistentSkill[t.character]||0:0;
    const setRefresh=Math.max(0,relative(o.setEnd,set+defaultRefresh)-set);
    const weaponRefresh=Math.max(0,relative(o.weaponEnd,weapon)-weapon);
    return {e,q,weapon,set,switchAt,shenhe,setRefresh,refreshable,weaponRefresh,duration,other:duration('other',null),weaponDuration:duration('weaponDuration',weaponDurations[t.weapon]),setDuration:duration('setDuration',setDurations[t.set])};
  }

  function timing(config,metric){
    const windows=[],owners={},casts={};
    (config.teammates||[]).forEach((t,i)=>{
      if(!t.character)return;
      const ts=relativeTiming(config,metric,i),name=t.character,cons=Number(t.cons)||0;
      const map=owners[name]={};
      casts[name]={e:sec(ts.e),q:sec(ts.q),skill:sec(Math.max(ts.e,ts.q)),weapon:sec(ts.weapon),refresh:sec(ts.weapon+ts.weaponRefresh)};
      const add=(key,start,duration,extension=0)=>{
        if(duration==null)return;
        map[key]=windows.length;
        windows.push([sec(start),sec(start+duration+extension)]);
      };
      const first=Math.min(ts.e,ts.q),last=Math.max(ts.e,ts.q);
      const definitions={...characterDurations[name]};
      if(name==='申鹤')Object.assign(definitions,{e:ts.shenhe==='hold'?15:10,q:cons>=2?18:12,flat:ts.shenhe==='hold'?15:10,shred:cons>=2?20:14});
      if(name==='珐露珊'&&cons>=2)Object.assign(definitions,{q:18,flat:18});
      if(name==='爱可菲'&&t.castE!==false)add('shred',ts.e,12,persistentSkill[name]);
      else if(definitions.shred)add('shred',name==='申鹤'?ts.q:last,definitions.shred);
      add('e',ts.e,definitions.e);
      add('q',ts.q,definitions.q);
      add('skill',t.castE===false?ts.q:t.castQ===false?ts.e:last,definitions.skill);
      add('flat',['申鹤','沃雅妮莎','莉奈娅','茜特菈莉','希诺宁'].includes(name)?ts.e:ts.q,definitions.flat??definitions.e);
      add('hua',ts.switchAt,definitions.hua);
      add('other',first,ts.other);
      add('weapon',ts.weapon,ts.weaponDuration,ts.weaponRefresh);
      add('set',ts.set,ts.setDuration,ts.setRefresh);
      if(t.set==='烬城勇者绘卷'&&ts.setDuration!==undefined)add('scrollNightsoul',ts.set,ts.duration('setDuration',20),ts.setRefresh);
      if(name==='夜兰')for(let elapsed=0;elapsed<15;elapsed++)add('yelan'+elapsed,ts.q+elapsed,1);
    });
    const activeAt=at=>windows.map(([start,end])=>at>=start&&at<end);
    const castStates=Object.fromEntries(Object.entries(casts).map(([name,times])=>[name,Object.fromEntries(Object.entries(times).map(([k,at])=>[k,activeAt(at)]))]));
    return at=>({owners,active:activeAt(at),castStates});
  }

  function yelanElapsed(phase){
    const windows=phase.owners['夜兰']||{};
    const key=Object.keys(windows).find(key=>key.startsWith('yelan')&&phase.active[windows[key]]);
    return key?Number(key.slice(5)):-1;
  }

  function effectActive(phase,e){
    const m=phase.owners[e.owner];
    if(!m||e.type==='talent')return true;
    const isOn=key=>m[key]===undefined||phase.active[m[key]];
    const source=e.source,key=e.key;
    if(e.category==='武器')return isOn('weapon');
    if(e.category==='圣遗物')return isOn(source==='烬城勇者绘卷'&&e.value===28?'scrollNightsoul':'set');
    if(/祝赐|祝礼/.test(source))return true;
    if(!isOn('other'))return false;
    if(e.type==='flat')return isOn('flat');
    if(e.owner==='申鹤')return isOn(key.startsWith('res_')?'shred':source.endsWith('E')?'e':'q');
    if(e.owner==='爱可菲')return isOn(key.startsWith('res_')?'shred':'skill');
    if(e.owner==='沃雅妮莎')return isOn('e');
    if(e.owner==='奥黛塔')return isOn(/华彩|C6/.test(source)?'hua':source.endsWith('C4')?'q':'e');
    if(e.owner==='叶洛亚')return isOn(key==='defPlus'?'q':'skill');
    if(e.owner==='哥伦比娅')return !source.endsWith('Q')||isOn('q');
    if(e.owner==='夜兰')return isOn(key==='hpPct'?'e':'q');
    if(['班尼特','芙宁娜','莫娜','云堇','伊安珊','罗莎莉亚','珐露珊'].includes(e.owner))return isOn('q');
    if(['钟离','希诺宁','茜特菈莉','莉奈娅'].includes(e.owner))return isOn('e');
    if(source.includes(e.owner+'Q')||e.owner==='枫原万叶'&&source.endsWith('C2领域'))return isOn('q');
    if(m.skill!==undefined)return isOn('skill');
    return isOn('e');
  }

  g.GRotation={definitions,relativeTiming,timing,effectActive,yelanElapsed};
  if(typeof module!=='undefined')module.exports=g.GRotation;
})(globalThis);
