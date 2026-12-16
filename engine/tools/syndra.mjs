import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {writeFileSync,mkdirSync} from 'node:fs';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Syndra');
const page=[8230,8226,8210,8237,9105,8017,5008,5008,5011];
const stages={
 lane:[7,9,30,3,1400,35,1001],one:[9,13,40,5,1700,40,1001],
 two:[13,19,80,10,2300,50,3020],three:[15,25,100,10,2600,55,3175],
 four:[17,29,120,10,2900,60,3175],full:[18,33,120,10,3200,65,3175]
};
function run(j,mode,hpOverride,mrOverride){
 const {stage,ids}=j,[level,minute,stacks,legend,health,resist]=stages[stage];
 const splinters=j.stacks??stacks;
 const Q=Math.min(5,Math.ceil(level/2)),R=level>=16?3:level>=11?2:1,W=Math.min(5,level-Q-R-1);
 const hp=hpOverride??health,mr=mrOverride??resist;
 const s=new Sim(data,cards,{champion,level,minute,ranks:{Q,W,E:level-Q-W-R,R},quest:level>=15?'mid':undefined,items:ids,runes:page,
   state:{'rune:9105':{legend},'rune:8226':{mana:level===7?125:level===9?200:250},'item:3003':{charged:200},'champion:Syndra':{splinters}}},
   KITS.Syndra,[{hp,armor:100,mr,champion:true}],{endOnKill:false,distance:650,movement:'stand',assumeNearby:false,crit:'expected'});
 installProcs(s);s.deadline=mode==='long'?20:45;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start(s);
 const meta={hp:Math.round(s.stat('hp')),ap:Math.round(s.stat('ap')),mana:Math.round(s.mana),ah:s.haste('E'),ms:Math.round(s.stat('moveSpeed')),e:+(.25+s.cooldownOf('E')).toFixed(3)};
 let id=0,t0=0,t2=0,one=0,early=0,second=0,oom=false;
 const cast=slot=>{
   s.currentAction=slot;s.activation=++id;
   s.kit.actions[slot](s,{do:slot});
   s.runUntil(Math.min(s.deadline,s.busyUntil));
 };
 if(mode==='long'){
   for(let i=1;i<=400;i++)s.at(i/20,()=>{if(s.target.damageTaken>=hp)s.target.damageTaken=0});
   try{
    while(s.now<20-1e-6&&id<80){
      const ready=x=>(s.cooldownUntil[x]??0)<=s.now+1e-6;
      const afford=x=>s.mana>=s.manaCost(x);
      const live=s.counters['Dark Spheres']?.at(-1)?.v;
      if(ready('E')&&live&&afford('E')){cast('E');continue}
      if(ready('Q')&&afford('Q')){cast('Q');continue}
      if(ready('W')&&afford('W')){cast('W');continue}
      if(['E','Q','W'].some(x=>ready(x)&&!afford(x)))oom=true;
      s.runUntil(Math.min(20,...['E','Q','W'].map(x=>s.cooldownUntil[x]).filter(t=>t>s.now+1e-6)));
    }
   }catch(err){if(!(err instanceof FightOver))throw err}
   s.finish();assert(id<80&&!s.warnings.length);
   const d=t=>s.damages.reduce((a,x)=>a+(x.t<=t?x.final:0),0);
   return {avg:Math.round(Array.from({length:21},(_,i)=>d(10+i*.5)/(10+i*.5)).reduce((a,b)=>a+b)/21),spent:Math.round(s.manaSpent),oom,stuns:s.damages.filter(x=>x.label.includes('Scatter the Weak')).map(x=>x.t)};
 }
 if(mode==='prep'){
   const targets=s.targetsHit;s.targetsHit=()=>[];
   cast('Q');s.runUntil(s.cooldownOf('Q')+.02);s.targetsHit=targets;
   assert.equal(s.target.damageTaken,0);t0=s.now;
 }
 if(['lane','quickLane','miss'].includes(mode)){
   // Both spells miss. Cast and charge clocks still run.
   const targets=s.targetsHit;
   if(mode==='miss')s.targetsHit=()=>[];
   cast('Q');cast('E');
   if(mode!=='miss'){cast('W');cast('Q');second=s.now}
   s.runUntil(Math.max(s.now+.65,s.cooldownUntil.E));
   s.targetsHit=targets;one=Math.round(s.target.damageTaken);
   if(mode==='miss')assert.equal(one,0);
   if(mode!=='miss')s.target.damageTaken=Math.max(0,s.target.damageTaken-100);
   t0=s.now;
 }
 cast('Q');cast('E');cast('W');
 const fast=['fast','quickLane'].includes(mode);
 if(!fast){cast('Q');t2=s.now-t0}
 cast('R');s.runUntil(s.now+4);s.finish();
 assert(!s.warnings.length&&!s.build.warnings.length,JSON.stringify([j,s.warnings,s.build.warnings]));
 const shots=s.damages,kill=shots.find(x=>x.hpAfter<=0)?.t??null;
 const r=shots.filter(x=>x.label.startsWith('Unleashed Power ('));
 assert(r.length===(fast?4:mode==='prep'?6:5),JSON.stringify([mode,j,r.length]));
 early=shots.filter(x=>x.t<=t0+3).reduce((a,x)=>a+x.final,0);
 return {...meta,active:Math.round(Math.max(...s.statSamples.map(x=>x.stats.moveSpeed))),one,t0,t2,second,kill,early:Math.round(early),left:Math.max(0,Math.round(hp-s.target.damageTaken)),spent:Math.round(s.manaSpent),damage:Math.round(s.target.damageTaken),storm:shots.some(x=>x.key==='item:4646')};
}
function measure(j){
 const [level,,,,hp,mr]=stages[j.stage];
 const row={...j,fast:run(j,'fast'),combo:run(j,'combo'),miss:run(j,'miss'),long:run(j,'long',level>=15?5500:3400,level>=15?150:90)};
 if(level<=13){row.lane=run(j,'lane');row.quick=run(j,'quickLane')}
 if(level>=13){
   row.grid=[];
   for(const h of [hp-300,hp,hp+300,hp+600])for(const m of [mr,mr+20,mr+40]){
     const a=run(j,'fast',h,m),b=run(j,'combo',h,m);
     const prep=run(j,'prep',h,m);
     row.grid.push({h,m,fast:a.kill,combo:b.kill,left:b.left,prep:prep.kill===null?null:prep.kill-prep.t0});
   }
 }
 return row;
}
const jobs=[];
function add(stage,items,stacks,boot=stages[stage][6]){
 const ids=[...items,boot];if(stages[stage][0]<=9)ids.push(1056);
 jobs.push({stage,ids,stacks});
}
for(const a of [3802,3145])for(const n of [30,40])add('lane',[a],n);
for(const a of [4646,6655,2503,3003])for(const n of [35,40])add('one',[a],n);
for(const a of [2503,6655,3040,4646]){
 for(const b of [4629,4646,4628,4645,3089,3137,3135,6653,3102]){
   if(a===b)continue;
   add('two',[a,b]);
   if([4629,4646,4628,4645].includes(b)){
    for(const c of [3089,3135,3137])add('three',[a,b,c]);
    for(const p of [3135,3137]){
      add('four',[a,b,3089,p]);
      for(const f of [4629,4646,4628,4645,6653,3102,3157,3150]){
       if(f===a||f===b||[4629,4646,4628,4645].includes(f)&&f<b)continue;
       add('full',[a,b,3089,p,f]);
      }
    }
   }
 }
}
for(const a of [2503,6655])for(const b of [4629,4646]){
 for(const p of [3089,3135,3137])add('three',[a,b,p],80);
 add('four',[a,b,3089,3135],100);
 for(const boot of [3158,3009])add('two',[a,b],80,boot);
 for(const n of [60,100])add('two',[a,b],n);
 for(const boot of [3171,3170])add('three',[a,b,3089],100,boot);
}
if(isMainThread){
 const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,k)=>k%10===i)});
  w.once('message',resolve);w.once('error',reject);
 })))).flat();
 console.log(rows.length);
 mkdirSync('../reports/syndra',{recursive:true});
 writeFileSync('../reports/syndra/windows.json',JSON.stringify({stages,page,rows}));
}else parentPort.postMessage(workerData.map(measure));

