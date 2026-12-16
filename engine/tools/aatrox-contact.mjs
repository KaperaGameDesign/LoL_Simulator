// From engine: node --experimental-strip-types --no-warnings tools/aatrox-contact.mjs
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {installProcs} from '../src/combat/procs.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {pressure,data,cards,champion} from './aatrox.mjs';

// Each cue gives the earliest input and separation. Lowercase q = blade, x = missed cast.
const escape=[[1.35,'Q',600],[2,'w',580],[2.9,'qE',455]];
const catchW=[[1.35,'Q',600],[2,'W',580],[2.9,'QE',455],[3.65,'A',150],[4.2,'Q',160],[5,'A',150]];
const split=[[.6,'A',150],[2,'x',610],[3,'w',580],[4,'q',300],[5,'A',150],
  [6,'Q',150],[7,'A',150],[8.6,'A',150],[10.5,'A',150],[14,'qE',570],[18,'QE',465]];
const duel=[...catchW,[6.7,'A',150],[8.3,'A',150],[10,'q',340],[11.3,'QE',455],
  [12,'A',150],[12.7,'Q',150],[13.7,'A',150]];
const profiles={
  mage:[2800,105,65,6,1300,[0,.15,.85],escape],
  adc:[2600,100,60,6,1550,[.85,.1,.05],escape],
  pull:[4653,220,129,6,1600,[.4,.35,.25],catchW],
  pair:[4653,220,129,6,1600,[.4,.35,.25],catchW,2],
  focus:[4653,220,129,6,2450,[.4,.35,.25],catchW,2],
  tank:[6500,310,170,20,800,[.25,.25,.5],split],
  fighter:[4100,170,105,15,1700,[.55,.3,.15],duel],
  nasus:[5277,352,266,15,1450,[.65,.05,.3],duel],
};
const cores={titan:[2501,3748,3053,6694],bulk:[2501,3053,3065,3071],
  blade:[2501,3053,6694,3161],cleave:[2501,3053,3071,3161],burst:[6698,6694,6699,3161]};
const slots=[3078,6692,3161,2517,6610,3065,6665,6333,2501,3053,6699];
const sum=(a,k)=>Math.round(a.reduce((n,x)=>n+x[k],0));
function fight(items,name,gw=false,siphon=250){
  const [hp,armor,mr,time,dps,mix,cues,n=1]=profiles[name];
  const s=new Sim(data,cards,{champion,level:20,quest:'top',minute:35,ranks:{Q:5,E:5,W:5,R:3},
    items,runes:[8010,9111,9104,8014,8429,8242,5008,5008,5001],
    state:{'rune:9104':{legend:10},'item:3008':{takedowns:10}}},
    KITS.Aatrox,Array.from({length:n},()=>({hp,armor,mr,champion:true})),
    {assumeNearby:false,crit:'expected',movement:'stand',distance:700,grievous:gw});
  installProcs(s);
  const debt=pressure(s,time,dps,mix);
  let proc=false,enemyHeal=0;
  if(name==='nasus'){
    const target=s.target,heal=value=>{
      if(s.over)return;
      const actual=Math.min(value,target.damageTaken);
      target.damageTaken-=actual;enemyHeal+=actual;
    };
    for(let t=3;t<time;t+=2)s.at(t,()=>heal(siphon));
    const damage=s.damage.bind(s);
    s.damage=(...args)=>{
      const hit=damage(...args);
      if(!proc&&hit.hpAfter>0&&hit.hpAfter<.3*hp){
        proc=true;target.maxHp+=300;
        for(let i=1;i<=19;i++)s.at(s.now+i*.25,()=>heal(1243/19));
        s.at(s.now+5,()=>{target.maxHp-=300;target.damageTaken=Math.min(hp-1,target.damageTaken)});
      }
      return hit;
    };
  }
  s.deadline=time;
  s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start(s);
  let id=0;
  const src='item:'+items.find(x=>[3748,6698].includes(x));
  function cast(slot,code,overlap=false){
    s.currentAction=slot;s.activation=id++;s.concurrent=overlap;
    try{
      if(slot==='active')s.useActive(src);
      else s.kit.actions[slot](s,{do:slot,sweet:code[0]==='Q',pull:code==='W',targets:n});
    }finally{s.concurrent=false}
  }
  try{
    cast('R','R');
    for(const [t,code,d] of cues){
      s.runUntil(Math.max(s.now,t,s.busyUntil));
      if(s.over)break;
      const slot=code==='A'?'AA':code==='x'?'Q':code[0].toUpperCase();
      s.motion.report.distance=d;
      cast(slot,code);
      if(code.endsWith('E')&&(s.cooldownUntil.E??0)<=s.now)cast('E',code,true);
      if(code==='x')s.motion.report.distance=700;
      if(code==='A'&&src!=='item:undefined'){
        s.runUntil(s.busyUntil);
        if(!s.over&&s.hooks.activeReadyAt(s,src,0)<=s.now&&(s.cooldownUntil[src]??0)<=s.now){
          cast('active',code);
          if(items.includes(3748))cast('AA',code);
        }
      }
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  s.runUntil(time);s.finish();
  assert(!s.build.warnings.length&&!s.warnings.some(w=>!String(w).includes('missed')),JSON.stringify(s.warnings));
  const st=s.statSamples[0].stats,h=s.heals.filter(x=>x.kind!=='regen'&&!x.ally&&x.key!=='rune:9111');
  const hits=s.damages.filter(x=>x.target===0),round=Math.round;
  const left=s.targets.map(t=>Math.max(0,t.maxHp-t.damageTaken));
  return {name,items,gw,siphon,ehp:round(st.hp/((mix[0]+mix[1])/(1+st.armor/100)+mix[2]/(1+st.mr/100))),
    damage:sum(hits,'final'),total:sum(s.damages,'final'),left:left.map(round),enemyHeal:round(enemyHeal),proc,
    killed:left[0]<=0,dead:s.diedAt,low:round(s.minHp),remaining:round(s.hp),debt:round(debt()),
    heal:sum(h,'effective'),waste:sum(h,'final')-sum(h,'effective'),shield:round(s.absorbed),
    drain:sum(h.filter(x=>x.label==='Umbral Dash'),'effective'),sheen:sum(hits.filter(x=>x.key==='item:3078'),'final'),
    hits:hits.map(x=>[+x.t.toFixed(2),x.label,round(x.final)]),casts:s.spans.map(x=>[+x.start.toFixed(2),x.name])};
}
const rows=[];
for(const [core,ids] of Object.entries(cores))for(const slot of slots.filter(x=>!ids.includes(x)))
for(const boot of [3047,3111,3008,3158])for(const name of Object.keys(profiles))
for(const gw of [false,true])for(const v of name==='nasus'?[0,200,250,300]:[0]){
  const r=fight([...ids,slot,boot],name,gw,v);
  rows.push({core,slot,boot,...r});
}
writeFileSync('../reports/aatrox/contact.json',JSON.stringify(rows));
console.log(rows.length);
