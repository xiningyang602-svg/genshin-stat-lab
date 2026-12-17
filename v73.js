/* 7.3 benchmarks. Treat each hit independently so limited buffs can expire. */
(function(g){
  'use strict';
  const R=g.GRULES,F=g.GCharacterFixes,{sum,repeat,extra}=F;
  const anna='安娜丝塔夏',dan='达妮卡',sc='stellarConduct',ss='stellarSwirl';
  const starKeys=['stellarConduct','stellarSwirl','stellarVortex'];
  const stars=(suffix,value)=>Object.fromEntries(starKeys.map(rx=>[rx+suffix,value]));
  const blessing=atk=>Math.min(14,Math.max(0,atk)*.007);
  const boost=({attr,calc})=>blessing(calc(attr.atk));
  // Each medal retains the original owner's element, including fractional shares.
  const medals=(cons,cryo,other)=>{
    const scale=cons>=4?1.3:1;
    return {
      cdmg:12*(cryo+other)*scale,
      atkPct:cons>=1?15*cryo*scale:0,
      mastery:cons>=1?60*other*scale:0
    };
  };
  const personalMedals=(cons,size,different,detail)=>{
    if(detail.noMedal||detail.sealed&&size>1&&cons<1)return medals(cons,0,0);
    if(!detail.sharing||size===1)return medals(cons,1,0);
    return medals(cons,size-different,different);
  };
  const supportMedals=(cons,size,cryo,{sealed,sharing})=>{
    if(sharing&&cons<1)return medals(cons,0,0);
    const share=sealed&&size>1?(cons>=1?3:1)/(size-1):0;
    return medals(cons,(cryo?1:0)+share,cryo?0:1);
  };
  const benchmarks={};
  function role(name){
    const details=[];
    R[name]={mainAttr:'atk,cpct,cdmg,mastery',defDmgIdx:0,buffs:[],details};
    benchmarks[name]=[];
    return (id,title,dmg,meta={})=>{
      const index=details.length;
      details.push({title,dmg,...meta});
      benchmarks[name].push({id,title,entries:[{index,count:1,reaction:'native',coverage:100,params:{}}],...meta});
    };
  }
  const a=role(anna);
  for(const [i,rx,label,code] of [[0,sc,'星超导','sc'],[1,ss,'星扩散','ss']]){
    const hit=(s,d,key,mult=1)=>d(s.talent.q[key+'星超导/星扩散伤害'][i]*mult,'',rx);
    const glory={reaction:rx,glory:true,sharing:true,note:'荣耀加护，按封存分享生效计算。一命起，每份冰元素荣勋加攻击，其他元素荣勋加精通。'};
    const grace={reaction:rx,grace:true,note:'慈爱加护，按已施放致新世界计算。'};
    const id='anna-'+code+'-';
    a(id+'night','Q永夜将明 · '+label,(s,d)=>hit(s,d,'永夜将明'),{...glory,recommended:i===0});
    a(id+'crown','后台苍星圣冕 · Q后一次攻击（含'+label+'）',({talent:t},d)=>sum([
      d(t.e['苍星圣冕冰元素伤害'],'e'),d(t.e['苍星圣冕星超导/星扩散伤害'][i],'',rx),d(t.q['苍星圣冕额外星超导/星扩散伤害'][i],'',rx)
    ]),{...grace,offField:true,sealed:true,recommended:i===0});
    a(id+'return','解封E凯旋 · '+label,(s,d)=>hit(s,d,'凯旋'),{...grace,sealed:true});
    const parts=['一','二','三','四','五'];
    const spear=(s,d,k,j)=>sum([repeat([0,1,0,2,2][j],()=>d(s.talent.e[k+'段冰元素伤害'],'a')),d(s.talent.e[k+'段星超导/星扩散伤害'][i],'',rx)]);
    a(id+'spear','长E后普攻五段合计 · '+label,(s,d)=>sum(parts.map((k,j)=>spear(s,d,k,j))),glory);
    parts.forEach((k,j)=>a(id+'n'+(j+1),'长E后普攻第'+k+'段 · '+label,(s,d)=>spear(s,d,k,j),glory));
    const cut=(s,d,k)=>hit(s,d,'裁灭'+k+'段');
    a(id+'judgment','解封E裁灭三段合计 · '+label,(s,d)=>sum([
      repeat(5,()=>d(s.talent.q['裁灭一段冰元素伤害'],'e')),...parts.slice(0,3).map(k=>cut(s,d,k))
    ]),glory);
    a(id+'last','裁灭第三段 · '+label,(s,d)=>cut(s,d,'三'),glory);
    a(id+'c6-return','C6 切人追加凯旋 · '+label,(s,d)=>hit(s,d,'凯旋',2),{...grace,cons:6,offField:true});
    a(id+'c6-last','C6 点按追加裁灭 · '+label,(s,d)=>hit(s,d,'裁灭三段',2.5),{...glory,cons:6});
  }
  a('anna-tap','点按E冰伤',({talent:t},d)=>d(t.e['点按技能伤害'],'e'));
  a('anna-hold','长按E冰伤',({talent:t},d)=>d(t.e['长按技能伤害'],'e'));
  a('anna-burst','Q致新世界冰伤',({talent:t},d)=>d(t.q['致新世界技能伤害'],'q'),{grace:true});
  a('anna-aim','满蓄力瞄准射击',({talent:t},d)=>d(t.a['满蓄力瞄准射击'],'a2'),{noMedal:true});
  extra(anna,'极星圣裁 · 荣勋',{
    cdmg:({params:p})=>p.medals.cdmg,
    atkPct:({params:p})=>p.medals.atkPct,
    mastery:({params:p})=>p.medals.mastery
  });
  extra(anna,'星耀祝礼 · 冰之权能',stars('Base',boost),{sort:9});
  extra(anna,'致新世界 · 星烁增伤',stars('',({talent:t})=>t.q['致新世界星烁反应伤害提升']),{check:s=>s.params.grace});
  extra(anna,'C2 慈爱 · 星烁暴伤',stars('Cdmg',50),{cons:2,check:s=>s.params.grace});
  extra(anna,'C2 荣耀 · 原伤害的130%',{multi:30},{cons:2,check:s=>s.params.glory});
  extra(anna,'C2 / C6 星烁擢升',stars('Elevated',({cons,params:p})=>5+(cons<6?0:p.glory?20:p.grace?10:0)),{cons:2});

  const b=role(dan),anchor={reaction:sc,anchor:true},clean={...anchor,clean:true};
  const sweep=(s,d,m=1)=>d(s.talent.e['荡除之志星超导伤害']*m,'',sc);
  b('dan-sweep','Q后荡除之志 · 星超导',sweep,{...clean,enhanced:true,sweep:true,recommended:true});
  b('dan-burst','净世卫仪 · 五段雷伤与两段星超导',({talent:{q}},d)=>{
    const [first,x]=q['一段雷元素伤害/星超导伤害'],[last,y]=q['五段雷元素伤害/星超导伤害'];
    return sum([d(first,'q'),d(x,'',sc),repeat(3,()=>d(q['二段/三段/四段雷元素伤害'],'q')),d(last,'q'),d(y,'',sc)]);
  },{...anchor,recommended:true});
  b('dan-guard','护持之志 · 星超导',({talent:t},d)=>d(t.e['护持之志星超导伤害'],'',sc),anchor);
  b('dan-sweep-base','Q前荡除之志 · 星超导',sweep,{...clean,sweep:true});
  b('dan-c2','C2 清扫御令 · 强化荡除之志',(s,d)=>sweep(s,d,1.5),{...clean,sweep:true,enhanced:true,cons:2});
  b('dan-joint','后台准雷定锚 · 单次协同雷伤',({talent:t},d)=>d(t.e['准雷定锚协同攻击伤害'],'e'),{anchor:true,guard:true,offField:true,partyReaction:sc});
  b('dan-anchor','准雷定锚 · 四段普攻雷伤',({talent:t},d)=>sum(['一','二','三','四'].map(k=>repeat(k==='三'?2:1,()=>d(t.e['准雷定锚普通攻击'+k+'段雷元素伤害'],'a')))),{anchor:true,partyReaction:sc});
  b('dan-e','E召唤雷伤',({talent:t},d)=>d(t.e['技能伤害'],'e'));
  b('dan-a','普通攻击首段（物理）',({talent:t},d)=>d(t.a['一段伤害'],'a','phy'));
  extra(dan,'准雷定锚 · 辉映减抗',{res_electro:30,res_cryo:30},{check:s=>s.params.anchor});
  extra(dan,'护持之志 · 攻击力',{atkPct:20},{check:s=>s.params.guard});
  extra(dan,'星耀祝礼 · 星超导基础提升',{stellarConductBase:boost},{sort:9});
  extra(dan,'净世卫仪 · 清扫者强化',{stellarConduct:({talent:t,cons})=>t.q['荡除之志伤害提升']*(cons>=1?2.2:1)},{check:s=>s.params.enhanced});
  extra(dan,'C2 祝歌 · 按本次命中消耗',{stellarConductFlat:({params:p,calc,attr})=>calc(attr.atk)*(p.clean?5:.8)},{cons:2,sort:9,check:s=>s.params.anchor});
  extra(dan,'C6 准雷定锚 · 擢升',{stellarConductElevated:15},{cons:6,check:s=>s.params.anchor});
  const sweepCrit=({attr,calc})=>Math.min(10,calc(attr.atk)*.005);
  extra(dan,'C6 荡除之志 · 双暴',{stellarConductCpct:sweepCrit,stellarConductCdmg:s=>10*sweepCrit(s)},{cons:6,sort:9,check:s=>s.params.sweep});
  const previous=F.params;
  F.params=(config,c,detail,scope,input)=>{
    const p=previous(config,c,detail,scope,input);
    if(c.key===anna){
      p.grace=!!detail.grace;p.glory=!!detail.glory;
      p.medals=personalMedals(config.cons,p.partySize,p.mArtisDiffCount,detail);
    }
    if(c.key===dan)for(const k of ['anchor','guard','enhanced','clean','sweep'])p[k]=!!detail[k];
    p.tsaritsa=c.key===anna||scope==='team'&&config.teammates?.some(t=>t.character===anna);
    return p;
  };
  g.GARTIFACTS['肇史之遗']={2:{title:'攻击力提高18%',data:{atkPct:18}},4:{title:'不灭明光 · 冰伤暴率与冰系星烁暴率',check:s=>s.params.firstSpark,data:{cpct_cryo:20,stellarConductCpct_cryo:20,stellarSwirlCpct_cryo:20,stellarVortexCpct_cryo:20}}};
  g.GARTIFACTS['遥天奉翠华引']={2:{title:'充能效率提高20%',data:{recharge:20}},4:{title:'元素战技、元素爆发伤害提升25%',data:{eDmg:25,qDmg:25}}};
  g.GV73={benchmarks,personalMedals,supportMedals,stars,blessing};
})(globalThis);
