// Run in engine with node --experimental-strip-types --no-warnings tools/aatrox-path.mjs
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {installProcs} from '../src/combat/procs.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {pressure,data,cards,champion} from './aatrox.mjs';
export const scenarios={
  // HP, resists and incoming DPS at full build, physical AA, other physical, seconds, targets
  kite:[2800,105,65,1250,.05,.1,5,1],
  catch:[4600,210,130,1650,.4,.35,6,1],
  brawl:[4800,215,140,1750,.45,.3,7,2],
  collapse:[5000,215,145,2400,.25,.3,7,3],
  duel:[4600,190,115,1800,.65,.25,12,1],
  chase:[5600,265,165,1275,.4,.35,14,1],
  magic:[5000,175,155,1750,.05,.1,12,2],
  frontline:[6000,280,175,2100,.4,.25,13,2],
};
const stages=[null,[9,11,2,1,1,.43,.36,.25],[12,17,4,1,2,.56,.49,.4],
  [15,23,5,3,2,.72,.68,.59],[17,28,5,4,3,.86,.84,.78],[20,35,5,5,3,1,1,1]];
export const purchases=[null,[10,13,3,1,1,.46,.40,.25],[13,19,5,1,2,.60,.54,.40],[16,25,5,3,3,.75,.70,.59]];
export function trial({ids,stage,off,feast,stress,armor,scale,boot,noReset,page},name,j){
  const [level,minute,E,W,R,hpScale,resScale,force]=(boot?purchases:stages)[stage];
  const [hp,ar,mr,dps,aa,phys,span,n]=scenarios[name];
  const time=span+[-1.2,-.55,0,.65,1.3][j];
  const items=boot?[...ids,boot]:stage===1?ids:[...ids,3047];
  const active=ids.find(x=>[3748,3074,6631,6698].includes(x));
  const deck=new Map(cards);
  if(off){
    const key='item:'+off,card=deck.get(key);
    deck.set(key,{...card,procs:[],amps:[],effects:off===3161?card.effects:[]});
  }
  const s=new Sim(data,deck,{champion,level,minute,quest:stage===5?'top':undefined,
    ranks:{Q:5,E,W,R},items,runes:[...(page??[8010,9111,9104,8014,8429,8242]),5008,5008,5001],
    state:{[page?.includes(9105)?'rune:9105':'rune:9104']:{legend:Math.min(10,stage*4)},'item:2517':{feast:!!feast},...(boot===3008?{'item:3008':{takedowns:stage*2}}:{})}},
    KITS.Aatrox,Array.from({length:n},()=>({hp:hp*hpScale,armor:armor??ar*resScale,mr:mr*resScale,champion:true})),
    {assumeNearby:false,crit:'expected',movement:'stand',distance:700,grievous:stress==='gw'});
  installProcs(s);
  if(feast)s.at(8,()=>s.setState('item:2517','feast',false));
  const debt=pressure(s,time,dps*force*(scale??(stress==='light'?.65:stress==='heavy'?1.5:1)),[aa,phys,1-aa-phys]);
  s.deadline=time;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start(s);
  const st=s.statSamples[0].stats;
  const initial=s.stat('ad');
  let id=0,cd=0,ad=0,tries=0,success=0;
  const gap=[3.7,2.85,3.35,3.05,3.95][j];
  // D = Q with E if available. Lowercase d misses outright without it. B = blade.
  const cues=name==='kite'?[[1.25,'D'],[2,'w'],[2.8,j%2?'B':'d']]:
    name==='chase'?[[.5,'A'],[1.7,'X'],[2.5,'w'],[3.2,'B'],[4,'A'],[5,'D'],[6,'A'],[7.7,'A'],[10,'d'],[11.5,'B'],[12.6,'A'],[13,'D']]:
    name==='catch'?[[1.35,'Q'],[2,'W'],[2.9,'D'],[3.65,'A'],[4.2,'Q'],[5,'A']]:
    [[.55,'Q'],[1.2,'W'],[1.85,'D'],[2.6,'A'],[4,'A'],[1.85+gap,['Q','d','D','Q','d'][j]],[2.62+gap,'A'],
      [7.95,'A'],[8.7,'D'],[9.45,'w?'],[10,'B'],[10.8,'A'],[11.6,'D'],[12.45,'A']];
  function cast(slot,code,overlap=false){
    s.currentAction=slot;s.activation=id++;s.concurrent=overlap;
    try{s.kit.actions[slot](s,{do:slot,sweet:code!=='B',pull:code==='W',targets:n})}
    finally{s.concurrent=false}
  }
  try{
    cast('R','R');
    for(let [t,code] of cues){
      s.runUntil(Math.min(time,Math.max(s.now,t,s.busyUntil)));
      if(s.over||s.now>=time)break;
      if(code==='w?'&&s.cooldownUntil.W>s.now)continue;
      const slot=code==='A'?'AA':code.startsWith('w')||code==='W'?'W':'Q';
      if(slot==='Q'){
        s.runUntil(Math.min(time,Math.max(s.now,s.cooldownUntil.Q??0)));
        if(s.over||s.now>=time)break;
      }
      const stageQ=s.nextStage.Q??1;
      const needs=/^[dD]$/.test(code),dash=needs&&(s.cooldownUntil.E??0)<=s.now;
      if(needs){tries++;if(dash)success++;else code=code==='d'?'X':'B'}
      s.motion.report.distance=slot==='AA'?150:slot==='W'?490:[600,455,250][stageQ-1];
      cast(slot,code);
      if(active&&slot==='AA'&&!s.over){
        s.runUntil(Math.min(time,s.busyUntil));
        const key='item:'+active;
        if(!s.over&&s.now<time&&s.hooks.activeReadyAt(s,key,0)<=s.now&&(s.cooldownUntil[key]??0)<=s.now){
          s.currentAction='active';s.activation=id++;s.useActive(key);
          if(active===3748&&!noReset)cast('AA','A');
        }
      }
      if(dash){
        cast('E',code,true);
        if(!cd){cd=s.cooldownUntil.E-s.now;ad=s.stat('ad')}
      }
      if(code==='X')s.motion.report.distance=720;
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  s.runUntil(time);s.finish();
  assert(!s.build.warnings.length&&!s.warnings.some(w=>!String(w).includes('missed')),JSON.stringify([items,s.warnings,s.build.warnings]));
  const heal=s.heals.filter(h=>!h.ally&&h.kind!=='regen'&&h.key!=='rune:9111');
  const sum=(xs,k)=>xs.reduce((a,x)=>a+x[k],0);
  const dmg=s.targets.map(t=>Math.min(t.maxHp,t.damageTaken));
  const p=s.damages.filter(x=>x.target===0);
  return {time,remaining:s.hp,dmg:dmg[0],total:dmg.reduce((a,b)=>a+b),low:s.minHp,shield:s.absorbed,
    ...(page?{conq:sum(heal.filter(x=>x.key==='rune:8010'),'effective'),triumph:sum(s.heals.filter(x=>x.key==='rune:9111'),'effective')}:{}),
    heal:sum(heal,'effective'),waste:sum(heal,'final')-sum(heal,'effective'),debt:debt(),
    ehp:st.hp/((aa+phys)/(1+st.armor/100)+(1-aa-phys)/(1+st.mr/100)),
    death:+(s.diedAt!==null),kill:+(s.target.damageTaken>=s.target.maxHp),initial,ad,cd,tries,success,
    q:p.filter(x=>x.slot==='Q').length,aa:p.filter(x=>x.label==='AA').length};
}
function run(job){
  const result={};
  for(const name in scenarios){
    const xs=Array.from({length:5},(_,j)=>trial(job,name,j));
    result[name]=Object.fromEntries(Object.keys(xs[0]).map(k=>[k,+((xs.reduce((a,x)=>a+x[k],0))/5).toFixed(3)]));
  }
  return {...job,result};
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/tools/aatrox-path.mjs')){
if(!isMainThread)parentPort.on('message',job=>parentPort.postMessage(run(job)));
else{
  const jobs=[],core=[3071,3161,6610,6692,3078],armor=[6333,2502],magic=[3065,4401,3156];
  function add(tag,ids,extra={}){
    if(new Set(ids).size!==ids.length||[[3053,3156],[3071,6694]].some(pair=>pair.every(x=>ids.includes(x))))return;
    jobs.push({tag,ids,stage:ids.length,...extra});
  }
  for(const a of [...core,2501,2517,6694,6699]){
    add('first',[a]);
    if(a!==6694)add('firstOff',[a],{off:a});
    for(const b of [...core,2501,2517,6694,6699,6333,3065,3053])if(core.includes(a)&&(!core.includes(b)||a<b))add('second',[a,b]);
  }
  for(const base of [[3071,3161],[3161,6610],[3161,6692],[3071,6610],[3071,2501],[3071,6699],[3071,6692]]){
    for(const x of [...armor,...magic,3053,2501,2517])add('third',[...base,x]);
    for(const a of armor)for(const m of magic)add('fourth',[...base,a,m]);
    for(const x of [...core,2501,2517,3053,6694,6699]){
      const ids=[...base,6333,3065,x];add('fifth',ids);
      if((base[0]===3161&&base[1]===6610||base[0]===3071&&base[1]===3161)&&x!==6694)add('fifthOff',ids,{off:x});
      if(x===2517)add('reset',ids,{feast:true});
    }
  }
  for(const a of [6692,3071,3161,6610,3078])add('budget',a===3071||a===6692?[a,1036]:[a],{stage:1});
  for(const job of [...jobs]){
    for(const stress of job.stage<3?['light']:['heavy','gw']){
      if(!job.off&&!job.feast)jobs.push({...job,stress});
    }
  }
  const sweep=process.argv[2]==='armor';
  if(sweep){
    jobs.length=0;
    for(const armor of [0,30,50,70,90,110,130,150,180,220,260,300,350])
      for(const id of [3071,3161,6694,6699])for(const base of [[],[6610,6333,3065,2501]])
        add('armor',[...base,id],{armor});
  }
  const rows=[];let next=0;
  jobs.sort((a,b)=>a.tag.localeCompare(b.tag)||a.ids.join().localeCompare(b.ids.join()));
  console.log(jobs.length);
  await Promise.all(Array.from({length:10},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function send(){if(next===jobs.length){w.terminate();resolve()}else w.postMessage(jobs[next++])}
    w.on('message',r=>{rows.push(r);send()});w.on('error',reject);send();
  })));
  rows.sort((a,b)=>a.tag.localeCompare(b.tag)||a.ids.join().localeCompare(b.ids.join())||String(a.stress).localeCompare(String(b.stress))||a.armor-b.armor);
  writeFileSync('../reports/aatrox/'+(sweep?'armor':'path')+'.json',JSON.stringify({names:Object.fromEntries([...new Set(rows.flatMap(r=>r.ids))].map(id=>[id,data.items[id].name])),scenarios,stages,rows}));
}
}
