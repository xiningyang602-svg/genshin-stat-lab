/* Support action starts, earliest transitions, and effect offsets at 60 frames/s.
 * Frame references: gcsim character skill/burst sources. Fallbacks are labelled estimates. */
(function(g){
  'use strict';
  const frames=n=>Math.round(n*60);
  const number=(value,fallback,min,max)=>value!==''&&value!=null&&Number.isFinite(Number(value))?Math.min(max,Math.max(min,Number(value))):fallback;
  // [effect, next action, swap]. The effect can land after the swap is available.
  const supportFrames={
    '芙宁娜':{E:[18,54,53],Q:[98,114,111]},
    '爱可菲':{E:[23,32,31],Q:[92,109,108]},
    '莫娜':{E:[0,28,43],Q:[107,115,127]},
    '申鹤':{E:[4,27,27],H:[33,45,44],Q:[78,100,98]},
    '班尼特':{E:[16,42,41],Q:[34,53,51]},
    '茜特菈莉':{E:[20,41,41],Q:[118,111,110]},
    '希诺宁':{E:[6,19,19],Q:[70,93,92],N:[17,20,20]},
    '哥伦比娅':{E:[21,28,26],Q:[86,122,122]},
    '叶洛亚':{E:[27,38,36],Q:[48,63,62]},
    '奥黛塔':{E:[23,41,40],Q:[110,107,106]},
    '阿罗夏':{E:[18,30,29],Q:[45,53,52]}
  };
  const fallbackFrames={E:[26,48,46],H:[37,61,58],Q:[76,111,108],N:[14,22,25]};
  const labels={E:'战技 E',H:'长按 E',Q:'爆发 Q',N:'普攻'};

  function shenheMode(config,metric,i){
    const value=config.axisSettings?.teammates?.[i]?.shenhe;
    if(value==='tap'||value==='hold')return value;
    if(config.supportMode==='manual'&&['tap','hold'].includes(config.teammates[i]?.mode))return config.teammates[i].mode;
    return metric.axis.normals?'hold':'tap';
  }

  function actionsFor(config,metric,i,burstAllowed=true){
    const t=config.teammates[i],o=config.axisSettings?.teammates?.[i]||{},name=t.character;
    const defaults={'申鹤':'QE','沃雅妮莎':'E','希诺宁':'E','班尼特':'EQ','莉奈娅':'E','钟离':'E'};
    const input=['E','Q','EQ','QE'].includes(o.actions)?o.actions:config.supportMode==='manual'?'EQ':defaults[name]||'EQ';
    return [...(burstAllowed?input:'E')].filter(k=>config.supportMode!=='manual'||(k==='E'?t.castE:t.castQ)).flatMap(k=>{
      if(k!=='E')return k;
      if(name==='申鹤'&&shenheMode(config,metric,i)==='hold'||name==='钟离')return 'H';
      return name==='希诺宁'?['E','N','N']:'E';
    });
  }

  function setup(config,metric){
    const o=config.axisSettings||{},members=config.teammates||[],carry=config.character;
    const swap=frames(number(o.swapDelay,.20,0,1.5));
    const pad=frames(number(o.setupActionDelay,.08,0,2));
    const furinaSlot=members.findIndex(t=>t?.character==='芙宁娜');
    const furinaBurst=furinaSlot>=0&&actionsFor(config,metric,furinaSlot).includes('Q');
    const escoffier=members.find(t=>t?.character==='爱可菲');
    const escoffierBurstAllowed=furinaSlot>=0?furinaBurst:escoffier?.weapon==='香韵奏者'||escoffier?.set==='昔日宗室之仪';
    const slots=members.flatMap((t,i)=>{
      if(!t?.character)return [];
      const codes=actionsFor(config,metric,i,g.GSupport.canBurst(t)&&(t.character!=='爱可菲'||escoffierBurstAllowed));
      return codes.length||t.weapon==='讨龙英杰谭'&&t.weaponActive?[{t,i,codes}]:[];
    });
    const chosenOrder=slots.some(({i})=>o.teammates?.[i]?.order>0);
    const defaultOrder=({t,i})=>{
      if(metric.axis.requiresCitlali&&t.character==='茜特菈莉')return 60;
      if(t.weapon==='讨龙英杰谭'&&(!t.buffTarget||t.buffTarget===carry))return 50+i;
      if(carry==='玛薇卡')return ({希诺宁:5,班尼特:10,茜特菈莉:30})[t.character]??(15+i);
      if(carry==='丝柯克')return ({芙宁娜:2,爱可菲:5,申鹤:10,沃雅妮莎:15,莫娜:20})[t.character]??(12+i);
      return 10+i;
    };
    slots.sort((a,b)=>chosenOrder?number(o.teammates?.[a.i]?.order,a.i+1,1,3)-number(o.teammates?.[b.i]?.order,b.i+1,1,3):defaultOrder(a)-defaultOrder(b));
    const escoffierAt=slots.findIndex(({t,codes})=>t.character==='爱可菲'&&codes.includes('Q'));
    const furinaAt=slots.findIndex(({i})=>i===furinaSlot);
    if(escoffierAt>=0&&furinaAt>escoffierAt){
      const [furina]=slots.splice(furinaAt,1);
      slots.splice(escoffierAt,0,furina);
    }
    const plan=[],support={},now={name:carry,at:0};
    const switchIn=to=>plan.push({name:to.name,label:'切入',at:to.at-swap,end:to.at,kind:'swap'});
    const carryPrep=metric.axis.preparation;
    const addCarryPrep=()=>{
      switchIn(now);
      plan.push({...carryPrep,name:carry,kind:'action'});
      now.name=carry;
      now.at=carryPrep.at;
    };
    let prepPlaced=!carryPrep;
    const prepReady=carryPrep?Math.max(carryPrep.end,carryPrep.at+60):0;
    for(let j=slots.length-1;j>=0;j--){
      const {t,i,codes}=slots[j],name=t.character,opt=o.teammates?.[i]||{};
      let estimated=false;
      const actions=codes.map((code,k)=>{
        const values=supportFrames[name]?.[code],last=k===codes.length-1;
        const [effect,next,exit]=values||fallbackFrames[code];
        const override=code==='Q'?opt.qAction:code==='N'?undefined:opt.eAction;
        if(!values&&!(Number(override)>0))estimated=true;
        const overrideFrames=Number(override)>0?frames(number(override,1,.1,8)):null;
        const label=code==='N'?'普攻 N'+(codes[k-1]==='N'?2:1):labels[code];
        return {name,label,kind:'action',code,delay:overrideFrames===null?effect:Math.min(effect,overrideFrames),duration:(overrideFrames??(last?exit:next))+pad,estimated:!values&&overrideFrames===null};
      });
      // Between consecutive character switches the outgoing character has at least one second on field.
      const actionFrames=actions.reduce((sum,row)=>sum+row.duration,0);
      const occupied=Math.max(60,actionFrames);
      if(!prepPlaced&&now.at-swap-occupied<prepReady+swap){addCarryPrep();prepPlaced=true;}
      switchIn(now);
      let at=now.at-swap-occupied;
      const data={casts:{},transferAt:now.at,recipient:now.name,estimated,codes};
      for(const action of actions){
        const {code,delay,duration}=action;
        plan.push({...action,at,end:at+duration,effect:at+delay});
        if(code!=='N')data.casts[code==='Q'?'q':'e']={at,effect:at+delay};
        if(code==='N')data.sample=at+delay;
        at+=duration;
      }
      support[i]=data;
      now.name=name;
      now.at-=swap+occupied;
    }
    if(!prepPlaced)addCarryPrep();
    const opening=metric.entries?.find(row=>row.axisFrame>=0);
    for(const data of Object.values(support))if(data.casts.q)data.firstCarryHit=opening?.axisFrame;
    plan.sort((a,b)=>a.at-b.at);
    return {plan,support,initial:now.name,escoffierBurstAllowed,swap:swap/60,pad:pad/60,origin:Math.min(0,...plan.map(a=>a.at)),estimated:Object.values(support).some(x=>x.estimated)};
  }

  g.GRotationSetup={setup,shenheMode};
  if(typeof module!=='undefined')module.exports=g.GRotationSetup;
})(globalThis);
