import {PAGE,stages} from './mel.mjs';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Mel');
const split=new Map(cards),echo=structuredClone(cards.get('item:6655'));
echo.procs[0].do[1].hits=3;split.set('item:6655',echo);
const round=Math.round;
function run(j,mode,pressure=0){
  const {stage,ids}=j,st=stages[stage],{level,minute,ranks,quest,legend,tear}=st;
  const burst=mode==='burst',group=mode==='group',all=mode==='all',live=mode==='kill';
  const [hp,armor,mr]=burst?st.soft:mode==='tank'?(st.tank??[st.tough[0]+1200,220,st.tough[2]+60]):st.tough;
  const s=new Sim(data,group?split:cards,{champion,level,minute,ranks,quest:quest?'mid':undefined,items:ids,runes:PAGE,
    state:{'rune:9105':{legend},'item:3003':{charged:tear??0},'item:2503':{others:group?2:0}}},
    KITS.Mel,[{hp,armor,mr,champion:true}],{endOnKill:false,distance:850,movement:'approach',assumeNearby:false,crit:'expected'});
  installProcs(s);const time=burst?4:pressure?8:20;
  s.deadline=time;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start?.(s);
  const meta={hp:round(s.stat('hp')),ms:round(s.stat('moveSpeed')),ah:s.haste('Q'),e:+(s.cooldownOf('E')+.25).toFixed(2),q:+(s.cooldownOf('Q')+.35-s.calc('Q','CDRefundChampHit')).toFixed(2)};
  // Periodic dummy heal keeps real max HP for Liandry. No reset in burst / TTK.
  if(!burst&&!live)for(let i=1;i<=time*10;i++)s.at(i/10,()=>{s.target.damageTaken=0});
  if(pressure)for(let i=1;i<=time*4;i++)s.at(i/4,()=>{
    s.takeDamage('physical',pressure*.4/4);if(!s.over)s.takeDamage('magic',pressure*.6/4);
  });
  let id=0,q=0,e=0,r=false,w=false,aa=false;
  const cast=slot=>{
    s.currentAction=slot;s.activation=++id;
    if(slot==='Q')q++;if(slot==='E')e++;
    if(slot==='AA')s.basicAttack();else s.kit.actions[slot](s,{do:slot,bolts:mode==='partial'?5:10});
    s.runUntil(Math.min(time,s.busyUntil));
  };
  try{
    cast('E');cast('Q');
    if(all){s.runUntil(1.05);cast('W');cast('AA');aa=true}
    if(burst)s.runUntil(time);
    while(s.now<time-1e-6&&!s.over&&id<50){
      if(live&&s.target.damageTaken>=hp)break;
      if(pressure&&!w&&s.now>=2){cast('W');w=true;continue}
      if(all&&!r&&s.now>=12&&s.mana>=s.manaCost('R')){cast('R');r=true;continue}
      const ready=['E','Q'].filter(x=>s.mana>=s.manaCost(x));
      const slot=ready.find(x=>s.cooldownUntil[x]<=s.now+1e-6);
      if(slot){cast(slot);continue}
      // Re-evaluate cooldowns when the volley refunds part of Q.
      s.runUntil(Math.min(time,s.nextEvent(),pressure&&!w?2:Infinity,all&&!r&&s.now<12?12:Infinity,...ready.map(x=>s.cooldownUntil[x])));
    }
  }catch(err){if(!(err instanceof FightOver))throw err}
  assert(id<50);s.finish();
  assert(!s.warnings.length&&!s.build.warnings.length,JSON.stringify([j,mode,s.warnings,s.build.warnings]));
  if(pressure)return s.diedAt===null&&s.minHp>=1;
  const d=t=>s.damages.reduce((a,x)=>a+(x.t<=t?x.final:0),0);
  if(live)return s.damages.find(x=>x.hpAfter<=0)?.t??null;
  if(burst)return {...meta,burst:round(d(time)),active:round(Math.max(...s.statSamples.map(x=>x.stats.moveSpeed)))};
  return {dps:round(d(20)/20),avg:round(Array.from({length:21},(_,i)=>d(10+i*.5)/(10+i*.5)).reduce((a,b)=>a+b)/21),q,e,spent:round(s.manaSpent),r,aa};
}
function measure(j){
  const row={...j,...run(j,'burst')};
  for(const key of ['solo','partial','tank','group','all','kill'])row[key]=run(j,key);
  if(j.detail){
    let lo=0,hi=2000;
    while(hi-lo>2){const m=Math.floor((lo+hi)/2);if(run(j,'solo',m))lo=m;else hi=m}
    row.limit=lo;
  }
  return row;
}
const jobs=[];
function add(stage,items,detail=true){
  jobs.push({stage,ids:[...items,['one','two'].includes(stage)?3020:3175],detail});
}
for(const a of [6655,2503,3040]){
  add('one',[a===3040?3003:a]);
  for(const b of [4629,4646,6653,4628,3089,3137,3135]){
    add('two',[a,b]);
    if([4629,4646,6653].includes(b))for(const c of [3089,3137,3135,4628])add('three',[a,b,c]);
  }
  const flex=[4629,4646,6653,4628,4645,3150,4633,3157,3102,3116];
  for(const p of [3135,3137,8010])for(const b of flex)for(const c of flex)if(b<c)
    add('full',[a,3089,p,b,c],p!==8010&&[b,c].every(x=>[4629,4646,6653,4628,4645,3150].includes(x)));
}
if(isMainThread){
 const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,k)=>k%10===i)});
  w.once('message',resolve);w.once('error',reject);
 })))).flat();
 console.log(rows.length);
 const full=rows.filter(x=>x.stage==='full');
 for(const r of full)r.sustained=['solo','partial','tank','group','all'].reduce((sum,k)=>sum+r[k].avg,0)/5;
 const burst=Math.max(...full.map(r=>r.burst)),sustained=Math.max(...full.map(r=>r.sustained));
 for(const r of full){
   r.scores={};
   for(const w of [0,25,40,50,75,100])r.scores[w]=w*r.burst/burst+(100-w)*r.sustained/sustained;
 }
 for(const w of [0,25,40,50,75,100]){
   const best=full.reduce((a,b)=>a.scores[w]>b.scores[w]?a:b);
   console.log(w,best.ids,best.ah,best.scores[w].toFixed(2));
 }
 assert(rows.every(r=>r.all.r&&r.all.aa&&r.solo.e>0&&r.solo.q>0&&Number.isFinite(r.solo.avg)));
 writeFileSync('../reports/mel/tempo.json',JSON.stringify(rows));
}else parentPort.postMessage(workerData.map(measure));
