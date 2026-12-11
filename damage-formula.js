/* Team result formula: a read-only view of the engine's completed hit trace.
 * The expression tree contains actual numeric operands, not a second optimizer.
 * Provenance comes from applied attribute records, not the current input form. */
(function(g){
  'use strict';
  const finite=n=>typeof n==='number'&&Number.isFinite(n),number=(n,f=0)=>finite(n)?n:f;
  const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
  const clamp=n=>Math.max(0,Math.min(1,n)),pct=n=>number(n)/100;
  const format=(n,d=6)=>finite(n)?Number(n).toLocaleString('zh-CN',{maximumFractionDigits:d}):'—';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const reactions={stellarConduct:'星超导',stellarSwirl:'星扩散',stellarVortex:'星辉冰旋',lunarCharged:'月感电',lunarBloom:'月绽放',lunarCrystallize:'月结晶',vaporize:'蒸发',melt:'融化',aggravate:'超激化',spread:'蔓激化',burning:'燃烧',bloom:'绽放',burgeon:'烈绽放',hyperBloom:'超绽放',swirl:'扩散',overloaded:'超载',superConduct:'超导',electroCharged:'感电',shatter:'碎冰'};
  const statNames={atk:'攻击力',hp:'生命值',def:'防御力',mastery:'元素精通',recharge:'元素充能效率',cpct:'暴击率',cdmg:'暴击伤害',dmg:'元素增伤',phy:'物理增伤',coloringDmg:'转化元素增伤',heal:'治疗加成',shield:'护盾强效'};
  const elements={cryo:'冰',pyro:'火',hydro:'水',electro:'雷',anemo:'风',geo:'岩',dendro:'草',physical:'物理'};
  const normalKinds=new Set(['normal','amplifying','additive']);
  const n=(value,label='',owner='')=>({type:'number',value:number(value),label,owner});
  const sum=(...parts)=>parts.length===1?parts[0]:{type:'sum',parts};
  const mul=(...parts)=>parts.length===1?parts[0]:{type:'mul',parts};
  const val=x=>x.type==='number'?x.value:x.type==='mul'?x.parts.reduce((a,b)=>a*val(b),1):x.parts.reduce((a,b)=>a+val(b),0);
  const productTerm=(expression,weight)=>close(weight,1)?expression:mul(n(weight,'次数/权重'),expression);
  const plusIf=(expression,value,label,owner)=>value?sum(expression,n(value,label,owner)):expression;
  const timesIf=(expression,value,label,owner)=>!close(value,1)?mul(expression,n(value,label,owner)):expression;
  function contextFor(result){const raw=result?.formulaContext||{},primary=raw.primary||'主C',teammates=(raw.teammates||[]).slice(0,3);return {primary,teammates,metricId:raw.metricId,metricTitle:raw.metricTitle};}
  // Some pinned character callbacks collapse several real hits into a single
  // numeric talent coefficient. These explicit legacy aggregate metrics must
  // not be presented as a single-hit formula even with one callback invocation.
  const compositeMetrics=new Set([
    '阿贝多:detail-2','阿贝多:detail-3','艾梅莉埃:detail-5','八重神子:detail-9','八重神子:detail-10',
    '旅行者·冰:detail-2'
  ]);
  const singleGroupedTalent=new Set(['夜兰:detail-3','夜兰:detail-4']); // explicitly divides the three-sword total by 3
  const singleCustomCrit=new Set(['梦见月瑞希:detail-5','梦见月瑞希:detail-7']); // one Swirl, C6 changes expected/crit factor, not number of hits
  function isSingleHit(result){
    if(!result||result.error||result.axis||result.details?.length!==1)return false;
    const d=result.details[0],ctx=contextFor(result),id=ctx.primary+':'+(ctx.metricId||''),combo=d.formulaCombination,w=combo?.weights?.[0];
    if(d.count!==1||d.calls?.length!==1||!w||!combo.verified||!d.calls[0].formula||!close(combo.expectedConstant,0)||!close(combo.criticalConstant,0))return false;
    if(compositeMetrics.has(id)||/总(?:伤|蒸发|融化|激化|星|月|输出)|总计|合计|完整|一轮|整轮|一套|全段|多段|两段|双段|[（(][2-9二三四五六七八九十]+段[）)]|[2-9二三四五六七八九十]+次伤害/.test((ctx.metricTitle||'')+' '+d.title))return false;
    if(combo.groupedTalentReads?.length&&!singleGroupedTalent.has(id))return false;
    if(singleCustomCrit.has(id)&&d.calls[0].kind==='transformative'&&d.calls[0].rx==='swirl')return true;
    return [w.expectedAvg,w.expectedHit,w.criticalAvg,w.criticalHit].every(v=>finite(v)&&v>=0)&&close(w.expectedAvg+w.expectedHit,1)&&close(w.criticalAvg+w.criticalHit,1);
  }
  function color(ctx,owner){if(!owner)return '';if(owner===ctx.primary)return ' self';const i=ctx.teammates.indexOf(owner);return i>=0?' ally-'+(i+1):owner==='手动补充'?' manual':' party';}
  const callName=c=>c.projection?'尼可投影':reactions[c.rx]||(c.kind==='inactive'?'未触发':(elements[c.element]||'')+'伤害');
  function renderMath(x,ctx,parent=0){
    if(x.type==='number')return '<span class="gfx-number'+color(ctx,x.owner)+'"'+(x.label?' title="'+esc(x.label)+'"':'')+'>'+esc(format(x.value))+'</span>';
    const priority=x.type==='mul'?2:1;
    const body=x.parts.map((part,i)=>{
      if(x.type==='sum'&&i&&part.type==='number'&&part.value<0)return ' <span class="gfx-operator">−</span> '+renderMath({...part,value:-part.value},ctx,priority);
      return (i?' <span class="gfx-operator">'+(x.type==='sum'?'+':'×')+'</span> ':'')+renderMath(part,ctx,priority);
    }).join('');
    return priority<parent?'（'+body+'）':body;
  }
  function baseExpression(call,ctx){
    const f=call.formula,owner=ctx.primary,raw=f.rawBase;
    let base;
    if(f.mode==='projection')base=sum(mul(n(call.attack,'结算攻击力'),n(pct(f.talentPct),'投影系数','尼可')),n(f.skillFlat,'投影固定基础值','尼可'));
    else if(f.mode==='talent'){
      const coefficient=f.skillPct?sum(n(pct(f.talentPct),'技能倍率',owner),n(pct(f.skillPct),'追加技能倍率')):n(pct(f.talentPct),'技能倍率',owner);
      base=mul(n(call.attack,'结算攻击力'),coefficient);
    }else{
      const b=f.basicExpression;
      if(b&&b.terms?.length){const parts=b.terms.map(t=>mul(n(t.value,statNames[t.key]||t.key),n(t.coefficient,'本次技能系数',owner)));if(b.constant)parts.push(n(b.constant,'技能固定基础值',owner));base=sum(...parts);if(!close(val(base),raw))base=n(raw,'本次技能基础值');}
      else base=n(raw,'本次技能基础值');
      if(f.skillPct)base=sum(base,mul(n(call.attack,'结算攻击力'),n(pct(f.skillPct),'附加技能倍率')));
    }
    if(f.mode!=='projection'){base=timesIf(base,1+pct(f.independentBonus),'独立倍率');base=plusIf(base,f.skillFlat,'技能基础附加');}
    return close(val(base),call.base)?base:n(call.base,'已结算的技能基础值');
  }
  function callExpression(call,channel='expected',ctx={primary:'主C',teammates:[]},includeFlat=true){
    const f=call.formula,critical=channel==='critical',target=includeFlat?(critical?call.hit:call.avg):(critical?f?.preFlatHit??call.hit:f?.preFlatAvg??call.avg);
    if(!f)return {expression:n(target,'已结算值'),verified:false,value:target};
    const crit=critical?f.critical:f.expectedCrit,r=f.reaction||{},extra=includeFlat?number(call.flatBaseAdded):0,owner=ctx.primary;
    let equation;
    if(normalKinds.has(call.kind)){
      let base=baseExpression(call,ctx);base=plusIf(base,number(call.additiveBase),'激化基础附加');base=plusIf(base,extra,'限次基础附加');
      equation=mul(base,n(f.normalBonus,'普通增伤乘区'),n(call.def,'防御乘区'),n(call.res,'抗性乘区'),n(crit,critical?'全暴击乘区':'期望暴击乘区'));
      if(call.kind==='amplifying')equation=mul(equation,n(call.amplificationFactor,'增幅反应乘区'));
    }else if(call.kind==='direct'){
      let base=baseExpression(call,ctx);base=timesIf(base,1+pct(r.reactionMulti),'反应独立倍率');if(!close(val(base),call.specialBase))base=n(call.specialBase,'反应基础值');
      const pre=mul(base,n(r.ratio,'反应倍率','共鸣与队伍'),n(1+pct(r.baseBonus),'反应基础提升'),n(1+number(r.masteryBonus)+pct(r.bonus),'反应增伤'));
      equation=mul(sum(pre,n(number(r.flat)+extra,'反应固定附加')),n(call.res,'抗性乘区'),n(1+pct(r.elevation),'擢升乘区'),n(crit,critical?'全暴击乘区':'期望暴击乘区'));
    }else if(call.kind==='transformative'){
      const pre=mul(n(r.ratio,'反应倍率','共鸣与队伍'),n(r.levelBase,'等级基础值',owner),n(1+number(r.masteryBonus)+pct(r.bonus),'反应增伤'));
      equation=mul(plusIf(pre,number(r.flat),'反应固定附加'),n(call.res,'抗性乘区'),n(critical?r.fixedCritical:r.fixedExpected,'剧变固定暴击规则'),n(r.coverage,'反应覆盖率'));
      if(extra)equation=sum(equation,mul(n(extra,'固定附加'),n(critical?call.flatCritFactor:call.flatFactor,'实际附加乘区')));
    }else if(call.kind==='indirect'){
      const v=r.indirect||{},scenarios=critical?v.criticalScenarios:v.scenarios,weighted=critical?v.criticalWeighted:v.expectedWeighted;
      const inner=scenarios?.length&&scenarios.length<=4?sum(...scenarios.map(s=>mul(n(s.probability,'暴击组合概率'),n(s.weighted,'贡献排序后的加权伤害')))):n(weighted,'全部暴击组合的加权伤害');
      equation=mul(inner,n(r.coverage,'反应覆盖率'));
    }else equation=n(0,'未触发');
    const verified=close(val(equation),target);
    return {expression:verified?equation:n(target,'已结算值'),verified,value:target};
  }
  function detailFormula(detail,ctx){
    const combo=detail.formulaCombination,expected=[],critical=[],parts=[],count=detail.count??1;
    const add=(list,expression,weight,label)=>{if(weight&&val(expression)!==0)list.push({expression,weight,label});};
    const calls=detail.calls||[];
    let verified=!!combo?.verified;
    for(const [i,c]of calls.entries()){
      const f=c.formula||{},w=combo?.weights?.[i]||{expectedAvg:1,expectedHit:0,criticalAvg:0,criticalHit:1};
      const simple=close(w.expectedAvg,1)&&w.expectedHit===0&&w.criticalAvg===0&&close(w.criticalHit,1)&&(f.flats||[]).every(x=>close(x.criticalSettlement,x.critical));
      const a=callExpression(c,'expected',ctx,simple),b=callExpression(c,'critical',ctx,simple),label=callName(c);
      verified&&=a.verified&&b.verified;
      add(expected,a.expression,w.expectedAvg*count,label);add(expected,b.expression,w.expectedHit*count,label);
      add(critical,a.expression,w.criticalAvg*count,label);add(critical,b.expression,w.criticalHit*count,label);
      if(!simple)for(const flat of f.flats||[]){
        add(expected,mul(n(flat.base,'限次附加',flat.owner),n(c.flatFactor,'实际期望附加乘区')),count,flat.source);
        const flatCritical=close(flat.criticalSettlement,flat.critical)?mul(n(flat.base,'限次附加',flat.owner),n(c.flatCritFactor,'实际全暴击附加乘区')):n(flat.criticalSettlement,'技能合并后的实际全暴击附加',flat.owner);
        add(critical,flatCritical,count,flat.source);
      }
      parts.push({call:c,detail,index:i,weights:w,simple,expected:a,critical:b});
    }
    if(combo?.expectedConstant)add(expected,n(combo.expectedConstant,'技能合并固定项',ctx.primary),count,'技能固定项');
    if(combo?.criticalConstant)add(critical,n(combo.criticalConstant,'技能合并固定项',ctx.primary),count,'技能固定项');
    const total=list=>list.reduce((a,b)=>a+val(b.expression)*b.weight,0);
    verified&&=close(total(expected),detail.total)&&close(total(critical),detail.critical);
    return {detail,parts,verified,expected:verified?expected:[{expression:n(detail.total,'技能实际合并值'),weight:1,label:detail.title}],critical:verified?critical:[{expression:n(detail.critical,'技能实际合并值'),weight:1,label:detail.title}]};
  }
  function describe(result){
    if(!result?.details?.length)return null;
    const ctx=contextFor(result),details=result.details.map(d=>detailFormula(d,ctx));
    const collect=channel=>details.flatMap(d=>d[channel]);
    const expected=collect('expected'),critical=collect('critical'),total=items=>items.reduce((a,b)=>a+val(b.expression)*b.weight,0);
    return {ctx,details,expected,critical,verified:details.every(d=>d.verified)&&close(total(expected),result.total)&&close(total(critical),result.critical),total:result.total,criticalTotal:result.critical,hasAxis:!!result.axis};
  }

  // Applied source ledger. Stat-key aliases here describe the actual storage
  // components exposed by the engine; any unknown remainder is explicit.
  function entry(key,value,owner,source,category='角色',more={}){return {key,value,owner,source,category,...more};}
  function mergeTerms(terms){const map=new Map();for(const e of terms){if(!finite(e.value)||Math.abs(e.value)<1e-10)continue;const id=JSON.stringify([e.key,e.owner,e.source,e.category,e.inputs||null,e.description||null]);const old=map.get(id);if(old)old.value+=e.value;else map.set(id,{...e});}return [...map.values()].filter(e=>Math.abs(e.value)>1e-10);}
  function select(d,keys){const out=[];for(const k of keys)for(const e of d.formulaSources||[])if(e.key===k)out.push({...e});return out;}
  function reconcile(terms,value,key,source='其余实际结算值'){const xs=mergeTerms(terms),total=xs.reduce((a,b)=>a+b.value,0),difference=number(value)-total;if(!close(total,number(value)))xs.push(entry(key,difference,'',source,'结算',{unresolved:true}));return xs;}
  function sourceTerms(d,keys,total,extra=[]){return reconcile([...select(d,keys),...extra],total,keys[0]||'value');}
  function scalarTerms(d,key){const st=d.formulaStats?.[key];if(!st)return [];
    const borrowed=key==='mastery'?['masteryBorrowed']:key==='atk'?['atkBorrowed']:key==='def'?['defBorrowed']:[];
    const raw=[...select(d,[key+'Base',key,key+'Plus',...borrowed]),...select(d,[key+'Pct']).map(e=>({...e,value:st.base*e.value/100}))];
    return reconcile(raw,st.value,key);
  }
  function statComponents(d,key){const stat=d.formulaStats?.[key];if(!stat)return null;
    const borrowed=key==='atk'?['atkBorrowed']:key==='def'?['defBorrowed']:[];
    return {stat,base:sourceTerms(d,[key+'Base'],stat.base),percent:sourceTerms(d,[key+'Pct'],stat.pct),flat:sourceTerms(d,[key,key+'Plus',...borrowed],stat.plus)};
  }
  function sourceLabel(e,ctx){
    let s=String(e.source||'实际结算值');const owner=e.owner;
    if(owner===ctx.primary){
      if(e.category==='武器'||e.category==='圣遗物'||e.category==='基础'||e.category==='输入')return s;
      const short=s.startsWith(owner)?s.slice(owner.length):s;
      if(/天赋/.test(short))return owner+' · 天赋';const cons=/([1-6])命|C([1-6])/.exec(short);if(cons)return owner+' · C'+(cons[1]||cons[2]);
      return owner+' · '+(short.split(/[：:，；]/)[0].replace(/^[ ·]+/,'')||'角色效果');
    }
    if(!owner||owner==='共鸣与队伍'||owner==='手动补充')return s;
    if(s.startsWith(owner))s=s.slice(owner.length).replace(/^[ ·：:]+/,'');
    if(/祝赐默认满/.test(s))s='祝赐';if(/已转移华彩/.test(s))s=s.replace(/已转移华彩\s*(\d+)/,'华彩 $1层');
    if(s.length>30)s=s.split(/[：:，；（]/)[0];
    return owner+' · '+(s||e.category||'增益');
  }
  const txt=(text)=>({text:String(text)});
  const term=(value,unit='',source='',owner='',op='',more={})=>({value,unit,source,owner,op,...more});
  function tracedTerms(list,unit='',firstBare=false,sign=1){return list.map((e,i)=>{const v=e.value*sign;return {...e,value:Math.abs(v),unit,op:i===0&&firstBare?(v<0?'−':''):(v<0?'−':'+')};});}
  function row(title,result,lines=[],note=''){return {title,result,lines,note};}
  const line=(tokens,label='')=>({tokens,label});
  function attributeRow(d,key,ctx){const c=statComponents(d,key);if(!c)return null;const {stat,base,percent,flat}=c;
    const lines=[line([term(stat.base,'','白值'+statNames[key]),txt('× (1'),...tracedTerms(percent,'%'),txt(')'),...tracedTerms(flat)])];
    if(base.length>1||base.some(e=>e.owner&&e.owner!==ctx.primary))lines.push(line(tracedTerms(base,'',true),'白值'));
    return row(({atk:'攻击区',hp:'生命区',def:'防御力区'})[key]||statNames[key],'= '+format(stat.value),lines);
  }
  function scalarRow(d,key,value){const unit=key==='recharge'?'%':'',terms=reconcile(scalarTerms(d,key),value,key);return row(statNames[key]||key,'= '+format(value)+unit,[line(terms.length?tracedTerms(terms,unit,true):[term(value,unit,'实际采用值')])]);}
  function multiplierRow(title,terms,actual,mastery=null,notes=''){const parts=[txt('1')];if(finite(mastery)&&mastery)parts.push(term(mastery*100,'%','精通转化','',mastery<0?'−':'+'));parts.push(...tracedTerms(terms,'%'));return row(title,'× '+format(actual),[line(parts)],notes);}
  function dynamicSource(ctx,key,value,source){return value?[entry(key,value,ctx.primary,source,'角色')]:[];}
  const skillKeys=(call,suffix)=> (call.tags||[]).map(t=>t+suffix);
  function critTerms(d,c,key,ctx){const f=c.formula,suffix=key==='cpct'?'Cpct':'Cdmg',rx=c.rx,keys=[...skillKeys(c,suffix),key+'_'+c.element];if(c.kind==='direct'||c.kind==='indirect')keys.push(rx+suffix,rx+suffix+'_'+c.element);
    return reconcile([...scalarTerms(d,key),...select(d,keys),...dynamicSource(ctx,key,f.dynamic?.[key],'本次技能条件')],key==='cpct'?c.cr:c.cd,key);
  }
  function critRow(d,c,ctx){const f=c.formula,raw=c.cr,cr=100*clamp(raw/100),cd=Math.max(0,c.cd),crTerms=critTerms(d,c,'cpct',ctx),cdTerms=critTerms(d,c,'cdmg',ctx);
    const lines=[line([...tracedTerms(crTerms,'%',true),txt('='),term(raw,'%','累计暴率'),...(!close(raw,cr)?[txt('→'),term(cr,'%','有效暴率限制')]:[])],'暴率'),
      line([...tracedTerms(cdTerms,'%',true),txt('='),term(c.cd,'%','累计暴伤'),...(!close(c.cd,cd)?[txt('→'),term(cd,'%','结算暴伤')]:[])],'暴伤')];
    if(c.kind==='indirect')return row('主C暴击属性','',lines,'分别参与各暴击组合的概率与贡献排序，不套用统一的期望暴击乘区。');
    lines.push(line([txt('1 + '+format(cr)+'% × '+format(cd)+'% = '+format(f.expectedCrit))],'期望'),line([txt('1 + '+format(cd)+'% = '+format(f.critical))],'全暴击'));
    return row('暴击区',close(f.expectedCrit,f.critical)?'× '+format(f.expectedCrit):'',lines);
  }
  function resistanceRow(d,c){const x=c.formula.resistance,keys=['kx','res_'+c.element];if(x.swirl)keys.push('fykx');const reductions=sourceTerms(d,keys,x.base-x.effective);
    const r=x.effective,expr=r<0?'1 − ('+format(r)+'%)/2':r<75?'1 − '+format(r)+'%':'1 / (1 + 4 × '+format(r)+'%)';
    return row('抗性区','× '+format(c.res),[line([term(x.base,'%','敌人基础'+(elements[c.element]||'')+'抗性'),...tracedTerms(reductions,'%',false,-1),txt('='),term(r,'%','实际抗性')]),line([txt(expr+' = '+format(c.res))])]);
  }
  function defenseRow(d,c){const f=c.formula,down=sourceTerms(d,['enemyDef',...skillKeys(c,'Def')],f.defDown),ignore=sourceTerms(d,['enemyIgnore','ignore',...skillKeys(c,'Ignore')],f.ignore);
    const lines=[line([txt('角色 '+f.level+'级 / 敌人 '+f.enemyLevel+'级')])];
    if(down.length)lines.push(line([...tracedTerms(down,'%',true),txt('='),term(f.defDown,'%','累计减防')],'减防'));
    if(ignore.length)lines.push(line([...tracedTerms(ignore,'%',true),txt('='),term(f.ignore,'%','累计无视')],'无视防御'));
    const a=f.level+100,b=f.enemyLevel+100;
    lines.push(line([txt(format(a)+' / ［'+format(a)+' + '+format(b)+' × (1 − '+format(100*clamp(pct(f.defDown)))+'%) × (1 − '+format(100*clamp(pct(f.ignore)))+'%)］')]));
    return row('防御乘区','× '+format(c.def),lines);
  }
  function dmgTerms(d,c,ctx){const f=c.formula,physical=c.element==='physical',key=physical?'phy':'dmg',dyn=f.dynamic?.[key],keys=['allDmg','dmg_'+c.element,...skillKeys(c,'Dmg')];if(!physical){keys.push('allElementDmg');if(c.tags?.includes('a'))keys.push('aElementDmg');}
    const extras=[...scalarTerms(d,key),...dynamicSource(ctx,key,dyn,'本次技能条件')];if(f.excludesNative)extras.push(entry(key,-f.excludesNative,ctx.primary,'异元素：扣除原元素固定增伤','角色'));if(f.coloring)extras.push(...scalarTerms(d,'coloringDmg'));
    return sourceTerms(d,keys,c.dmgBonus,extras);
  }
  function skillRow(d,c,ctx){const f=c.formula,lines=[],owner=ctx.primary;
    if(f.mode==='projection')lines.push(line([term(c.attack,'','结算攻击力'),txt('×'),term(f.talentPct,'%','投影倍率','尼可'),txt('+'),term(f.skillFlat,'','投影附加','尼可')]));
    else if(f.mode==='talent')lines.push(line([term(c.attack,'','结算攻击力'),txt('× ('),term(f.talentPct,'%','本次技能倍率',owner),...tracedTerms(sourceTerms(d,skillKeys(c,'Pct'),f.skillPct),'%'),txt(')')]));
    else if(f.basicExpression?.terms?.length){const parts=[];for(const t of f.basicExpression.terms){if(parts.length)parts.push(txt('+'));parts.push(term(t.value,'',statNames[t.key]||t.key),txt('×'),term(t.coefficient*100,'%','本次技能系数',owner));}if(f.basicExpression.constant)parts.push(txt('+'),term(f.basicExpression.constant,'','技能固定项',owner));if(f.skillPct)parts.push(txt('+'),term(c.attack,'','攻击力'),txt('× ('),...tracedTerms(sourceTerms(d,skillKeys(c,'Pct'),f.skillPct),'%',true),txt(')'));lines.push(line(parts));}
    else lines.push(line([term(f.rawBase,'','角色技能函数结算的基础值',owner),...(f.skillPct?[txt('+'),term(c.attack,'','攻击力'),txt('× ('),...tracedTerms(sourceTerms(d,skillKeys(c,'Pct'),f.skillPct),'%',true),txt(')')]:[])]));
    if(f.mode!=='projection'&&f.independentBonus)lines.push(line([txt('1'),...tracedTerms(sourceTerms(d,['multi',...skillKeys(c,'Multi')],f.independentBonus),'%'),txt('='),term(c.independentMultiplier,'','独立倍率')],'独立倍率'));
    if(f.mode!=='projection'&&f.skillFlat)lines.push(line(tracedTerms(sourceTerms(d,skillKeys(c,'Plus'),f.skillFlat),'',true),'技能基础附加'));
    const uplifts=(d.teamEffects||[]).filter(e=>e.type==='talent'&&e.status==='applied');if(uplifts.length)lines.push(line(uplifts.map(e=>term(e.value,'级',e.source,e.owner,'+')),'队伍天赋'));
    return row('技能基础区','= '+format(c.base),lines);
  }
  function reactionBonusTerms(d,c,ctx,r){const extra=[...dynamicSource(ctx,c.rx,['direct','indirect'].includes(c.kind)?c.formula.dynamic?.specialBonus:0,'本次技能反应条件')];for(const e of r.limited||[])extra.push({...e,value:number(e.appliedValue,number(e.value))});
    return sourceTerms(d,[c.rx,...(c.rx==='swirl'&&c.element==='cryo'?['swirlCryo']:[])],r.bonus,extra);
  }
  function flatRows(d,c,ctx){const f=c.formula,r=f.reaction||{},out=[];
    if(c.kind==='direct'||c.kind==='indirect'||c.kind==='transformative'){
      const special=c.kind==='transformative'?['fyplus']:['fyplus',c.rx+'Flat'];const terms=sourceTerms(d,special,number(r.flat),dynamicSource(ctx,'fyplus',c.kind==='transformative'?0:f.dynamic?.specialFlat,'本次技能固定附加'));
      if(terms.length)out.push(row('反应固定附加','+ '+format(r.flat),[line(tracedTerms(terms,'',true))]));
    }
    if(f.flats?.length){const terms=f.flats.map(x=>entry('flat',x.base,x.owner,x.source,x.category,{description:'本分项实际 '+format(x.count)+' 次；可用 '+format(x.quota)+' 次'}));out.push(row('实际限次附加','+ '+format(f.flats.reduce((v,s)=>v+s.base,0)),[line(tracedTerms(terms,'',true))]));}
    return out;
  }
  function rowsFor(part,ctx){
    const rank=owner=>owner===ctx.primary?0:ctx.teammates.includes(owner)?1+ctx.teammates.indexOf(owner):owner==='共鸣与队伍'?4:5;
    const d={...part.detail,formulaSources:[...(part.detail.formulaSources||[])].sort((a,b)=>rank(a.owner)-rank(b.owner))},c=part.call,f=c.formula;if(!f)return [];
    const r=f.reaction||{},rows=[],needed=new Set();
    if(normalKinds.has(c.kind)||c.kind==='direct'){
      if(f.mode==='talent'||f.mode==='projection'||f.skillPct)needed.add('atk');
      for(const t of f.basicExpression?.terms||[])needed.add(t.key);
      if(f.mode==='basic'&&!f.basicExpression)for(const k of f.readStats||[])needed.add(k);
    }
    if(['amplifying','additive','direct','indirect','transformative'].includes(c.kind))needed.add('mastery');
    for(const k of ['atk','hp','def','mastery','recharge','cpct','cdmg','dmg','phy','heal','shield'])if(needed.has(k)){
      const stat=d.formulaStats?.[k];if(!stat)continue;const v=k==='mastery'?c.em:stat.value;
      const x=['atk','hp','def'].includes(k)?attributeRow(d,k,ctx):scalarRow(d,k,v);if(x)rows.push(x);
    }
    if(normalKinds.has(c.kind)||c.kind==='direct')rows.push(skillRow(d,c,ctx));
    if(c.kind==='direct'||c.kind==='indirect'){
      rows.push(row('反应倍率','× '+format(r.ratio),[line([term(r.ratio,'',c.rx==='stellarConduct'?'极星辉域 · '+(d.params?.stellarConductCount??'—')+'次有效附着':(reactions[c.rx]||'月/星反应')+'倍率','共鸣与队伍'),...(c.kind==='indirect'?[txt('；'),term(r.levelBase,'','等级基础值',ctx.primary)]:[])])]));
      if(c.kind==='direct'&&r.reactionMulti)rows.push(multiplierRow('反应独立倍率',sourceTerms(d,[c.rx+'Multi'],r.reactionMulti),1+pct(r.reactionMulti)));
      rows.push(multiplierRow((reactions[c.rx]||'反应')+'基础提升',sourceTerms(d,['fypct',c.rx+'Base'],r.baseBonus),1+pct(r.baseBonus)));
      rows.push(multiplierRow((reactions[c.rx]||'反应')+'增伤区',reactionBonusTerms(d,c,ctx,r),1+number(r.masteryBonus)+pct(r.bonus),r.masteryBonus,'精通换算：6 × '+format(c.em)+' / (2000 + '+format(c.em)+') = '+format(100*number(r.masteryBonus))+'%'));
      rows.push(...flatRows(d,c,ctx));
      if(r.elevation)rows.push(multiplierRow('擢升区',sourceTerms(d,['elevated',c.rx+'Elevated'],r.elevation),1+pct(r.elevation)));
      rows.push(critRow(d,c,ctx));
      rows.push(resistanceRow(d,c));
    }else if(normalKinds.has(c.kind)){
      if(c.kind==='additive'){
        const terms=reactionBonusTerms(d,c,ctx,r);
        rows.push(row((reactions[c.rx]||'激化')+'基础附加','+ '+format(c.additiveBase),[line([term(r.ratio,'','反应倍率'),txt('×'),term(r.levelBase,'','等级基础值',ctx.primary),txt('× (1'),term(r.masteryBonus*100,'%','精通转化','','+'),...tracedTerms(terms,'%'),txt(') × '+format(r.coverage*100)+'%')])],'精通换算：5 × '+format(c.em)+' / (1200 + '+format(c.em)+')'));
      }
      rows.push(...flatRows(d,c,ctx));rows.push(multiplierRow((elements[c.element]||'')+'伤适用增伤',dmgTerms(d,c,ctx),f.normalBonus,null,c.dmgBonus<-100?'适用增伤乘区下限为0。':''));
      if(c.kind==='amplifying'){
        const terms=reactionBonusTerms(d,c,ctx,r);const tokens=[term(r.ratio,'','反应基础倍率'),txt('× (1'),term(r.masteryBonus*100,'%','精通转化','','+'),...tracedTerms(terms,'%'),txt(')')];
        rows.push(row((reactions[c.rx]||'增幅')+'乘区','× '+format(c.amplificationFactor),[line(tokens),...(r.coverage!==1?[line([txt('覆盖率 '+format(100*r.coverage)+'%：1 + 覆盖率 ×（增幅倍率 − 1）')])]:[])],'精通换算：25 × '+format(c.em)+' / [9 × (1400 + '+format(c.em)+')]'));
      }
      rows.push(critRow(d,c,ctx),defenseRow(d,c),resistanceRow(d,c));
    }else if(c.kind==='transformative'){
      rows.push(row((reactions[c.rx]||'剧变')+'基础倍率','',[line([term(r.ratio,'','反应倍率','共鸣与队伍'),txt('×'),term(r.levelBase,'','等级基础值',ctx.primary)])]));
      rows.push(multiplierRow((reactions[c.rx]||'反应')+'增伤区',reactionBonusTerms(d,c,ctx,r),1+number(r.masteryBonus)+pct(r.bonus),r.masteryBonus,'精通换算：16 × '+format(c.em)+' / (2000 + '+format(c.em)+')'));
      rows.push(...flatRows(d,c,ctx));
      if(c.fixedCritRate){const active=(d.teamEffects||[]).filter(e=>e.type==='condition'&&e.key==='transformCrit'&&e.status==='applied');const extra=active.length?active:dynamicSource(ctx,'transformCrit',c.fixedCritRate,'角色固定反应暴击');const terms=reconcile(extra,c.fixedCritRate,'transformCrit');rows.push(row('指定剧变暴击','',[line([...tracedTerms(terms,'%',true),txt('='),term(c.fixedCritRate,'%','固定暴率')]),line([term(c.fixedCritDamage,'%','固定暴伤')]),line([txt('期望 × '+format(r.fixedExpected)+'；全暴击 × '+format(r.fixedCritical))]) ]));}
      if(r.coverage!==1)rows.push(row('反应覆盖率','× '+format(r.coverage),[line([term(r.coverage*100,'%','实际覆盖率')])]));
      rows.push(resistanceRow(d,c));
    }
    return rows;
  }

  function termHTML(t,ctx){if(Object.hasOwn(t,'text'))return '<span class="gfx-operator">'+esc(t.text)+'</span>';const label=sourceLabel(t,ctx),input=t.inputs?Object.entries(t.inputs).map(([k,v])=>(statNames[k]||k)+' '+format(v)).join(' / '):'',title=[t.owner,t.description||t.source,input?'计算采用 '+input:''].filter(Boolean).join(' · ');
    const css=color(ctx,t.owner)+(t.unresolved?' remainder':'');
    return '<span class="gfx-token">'+(t.op?'<span class="gfx-operator">'+esc(t.op)+'</span>':'')+'<span class="gfx-term'+css+'"'+(title?' title="'+esc(title)+'"':'')+'><strong>'+esc(format(t.value))+(t.unit||'')+'</strong>'+(t.source?'<small>'+esc(label)+'</small>':'')+'></span></span>';}
  function rowHTML(r,ctx){return '<section class="gfx-zone"><div class="gfx-zone-head"><strong>'+esc(r.title)+'</strong><strong class="num">'+esc(r.result)+'</strong></div>'+r.lines.map(l=>'<div class="gfx-line">'+(l.label?'<span class="gfx-line-label">'+esc(l.label)+'</span>':'')+l.tokens.map(t=>termHTML(t,ctx)).join('')+'</div>').join('')+(r.note?'<div class="gfx-zone-note">'+esc(r.note)+'</div>':'')+'</section>';}
  function legend(model){const ctx=model.ctx,owners=[ctx.primary,...ctx.teammates,'共鸣与队伍'],manual=model.details.some(d=>(d.detail.formulaSources||[]).some(e=>e.owner==='手动补充'));if(manual)owners.push('手动补充');return '<div class="gfx-legend" aria-label="增益来源颜色">'+[...new Set(owners)].map(owner=>'<span class="gfx-owner'+color(ctx,owner)+'">'+esc(owner+(owner===ctx.primary?' · 自身/装备':''))+'</span>').join('')+'</div>';}
  function groupTerms(terms){const map=new Map();for(const t of terms){const key=JSON.stringify(t.expression),old=map.get(key);if(old){old.weight+=t.weight;if(old.label!==t.label)old.label='相同计算分项';}else map.set(key,{...t});}return [...map.values()].filter(t=>Math.abs(t.weight)>1e-10);}
  function sameEquation(a,b){return JSON.stringify(a.map(t=>[t.weight,val(t.expression)]))===JSON.stringify(b.map(t=>[t.weight,val(t.expression)]));}
  function summaries(model,channel){return {terms:groupTerms(model[channel])};}
  function summaryHTML(summary,ctx){return summary.terms.length?renderMath(sum(...summary.terms.map(t=>productTerm(t.expression,t.weight))),ctx):'0';}
  function finalLine(label,summary,value,ctx){return '<div class="gfx-final-line"><div class="gfx-kicker">'+esc(label)+'</div><div class="gfx-equation">'+summaryHTML(summary,ctx)+'</div><div class="gfx-answer num">≈ '+format(value,2)+'</div></div>';}
  function weightText(part){const w=part.weights,a=[],b=[];for(const [list,key,label]of [[a,'expectedAvg','期望'],[a,'expectedHit','暴击'],[b,'criticalAvg','期望'],[b,'criticalHit','暴击']])if(w[key])list.push(format(w[key])+' × '+label);return '合并系数：期望 '+(a.join(' + ')||'0')+'；全暴击 '+(b.join(' + ')||'0');}
  function indirectHTML(part,ctx){const c=part.call,r=c.formula?.reaction,ind=r?.indirect;if(!ind)return '';
    const rows=ind.people.map((p,i)=>{
      const flat=p.flats?.length?' + '+p.flats.map(x=>format(x.uncrit)).join(' + '):'';
      const eq='［'+format(r.ratio)+' × '+format(p.levelBase)+' × (1 + '+format(p.baseBonus)+'%) × (1 + '+format(600*p.mastery/(2000+p.mastery))+'% + '+format(p.bonus)+'%) + '+format(p.flat)+'］× '+format(c.res)+' × '+format(1+pct(p.elevation))+flat;
      return '<section class="gfx-contributor"><strong class="gfx-owner'+color(ctx,p.owner)+'">'+esc(p.owner)+'</strong><div class="gfx-zone-note">等级 '+esc(p.level)+' · 精通 '+format(p.mastery)+' · 暴率 '+format(p.cr)+'% · 暴伤 '+format(p.cd)+'%</div><div class="gfx-equation">'+esc(eq)+' ≈ '+format(p.base,2)+'</div>'+(p.flats||[]).map(x=>'<span class="gfx-term'+color(ctx,x.owner)+'"><strong>+'+format(x.base)+'</strong><small>'+esc((x.owner?x.owner+' · ':'')+x.source)+'</small></span>').join('')+'</section>';
    }).join('');
    const scenarios=list=>list.map(s=>'<tr><td>'+format(s.probability*100)+'%</td><td>'+s.ranking.map(p=>esc(ind.people[p.person]?.owner||'贡献人')+' '+format(p.value,2)+' × '+format(p.weight)+(p.included?'':'（不归主C）')).join(' / ')+'</td><td class="num">'+format(s.weighted,2)+'</td></tr>').join('');
    return '<section class="gfx-indirect"><h5>间接反应贡献与排序'+(ind.ownerOnly?'（只计主C）':'（计入已填贡献人）')+'</h5>'+rows+'<div class="gfx-zone-note">每种暴击组合先按伤害排序，分别使用 0.6 / 0.3 / 0.05 / 0.05 权重，再乘组合概率与覆盖率。</div><div class="table-wrap"><table class="data-table"><thead><tr><th>期望组合概率</th><th>贡献排名与权重</th><th>加权伤害</th></tr></thead><tbody>'+scenarios(ind.scenarios)+'</tbody></table></div><div class="table-wrap"><table class="data-table"><thead><tr><th>全暴击概率</th><th>贡献排名与权重</th><th>加权伤害</th></tr></thead><tbody>'+scenarios(ind.criticalScenarios)+'</tbody></table></div></section>';
  }
  function partHTML(part,ctx){const c=part.call,f=c.formula,rows=rowsFor(part,ctx),special=!normalKinds.has(c.kind),notes=[];
    if(special&&['direct','indirect','transformative'].includes(c.kind))notes.push('本反应不经过普通伤害增伤与防御乘区。');
    if(!part.simple)notes.push(weightText(part)+(f?.flats?.length?'；限次附加按本分项实际使用次数另加。':''));
    return '<section class="gfx-part">'+rows.map(r=>rowHTML(r,ctx)).join('')+indirectHTML(part,ctx)+(notes.length?'<p class="gfx-zone-note">'+esc(notes.join(' '))+'</p>':'')+'</section>';}
  function breakdownHTML(model){const d=model.details[0];return partHTML(d.parts[0],model.ctx)+(!d.verified?'<p class="gfx-zone-note">本指标采用角色技能函数的实际合并值。</p>':'');
  }
  function render(result){if(!isSingleHit(result))return '';const model=describe(result);if(!model)return '';
    const a=summaries(model,'expected'),b=summaries(model,'critical'),same=close(model.total,model.criticalTotal)&&sameEquation(a.terms,b.terms);
    const label=same?'最终结算 · 期望与全暴击':'期望伤害结算';
    return '<section class="gfx-team-formula" aria-label="组队完整计算公式"><div class="gfx-heading"><h4>组队完整计算公式</h4></div>'+legend(model)+'<div class="gfx-final">'+finalLine(label,a,model.total,model.ctx)+(same?'':finalLine('全暴击伤害结算',b,model.criticalTotal,model.ctx))+'</div><details class="gfx-breakdown"><summary><span>查看各乘区明细</span><span class="gfx-breakdown-hint">展开</span></summary><div class="gfx-breakdown-body">'+breakdownHTML(model)+'</div></details></section>';
  }
  g.GDamageFormula={describe,render,isSingleHit,callExpression,rowsFor,sourceTerms,statComponents,scalarTerms,value:val};if(typeof module!=='undefined')module.exports=g.GDamageFormula;
})(typeof window==='undefined'?globalThis:window);
