import {PAGE,stages} from './mel.mjs';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Mel'),off=new Map(cards);
off.set('item:3040',{...cards.get('item:3040'),procs:[]});
const round=Math.round;
function run({stage,ids},distance,{mode='dps',gap=Infinity,dps=0,noShield=false}={}){
 const st=stages[stage],{level,minute,ranks,quest,legend,tear}=st;
 const burst=['trade','ult'].includes(mode),near=distance===500;
 const [hp,armor,mr]=burst?st.soft:mode==='tank'?(st.tank??[st.tough[0]+1500,220,st.tough[2]+65]):st.tough;
 const s=new Sim(data,noShield?off:cards,{champion,level,minute,ranks,quest:quest?'mid':undefined,items:ids,runes:PAGE,
   state:{'rune:9105':{legend},'item:3003':{charged:tear??0},'item:2503':{others:mode==='group'?2:0}}},
   KITS.Mel,[{hp,armor,mr,champion:true}],{endOnKill:false,distance,movement:'stand',assumeNearby:false,crit:'expected'});
 installProcs(s);const time=burst?4.5:dps?8:20;
 s.deadline=time;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start?.(s);
 const meta={hp:round(s.stat('hp')),ms:round(s.stat('moveSpeed')),ah:s.haste('Q'),e:+(s.cooldownOf('E')+.25).toFixed(2),q:+(s.cooldownOf('Q')+.35-s.calc('Q','CDRefundChampHit')).toFixed(2)};
 if(!burst)for(let i=1;i<=time*20;i++)s.at(i/20,()=>{if(s.target.damageTaken>=hp)s.target.damageTaken=0});
 if(dps)for(let i=1;i<=time*4;i++)s.at(i/4,()=>{
   s.takeDamage('physical',dps*.4/4);if(!s.over)s.takeDamage('magic',dps*.6/4);
 });
 let id=0,q=0,e=0,w=false,r=false,aa=0,armed=false,last=-Infinity;
 const cast=slot=>{
   s.currentAction=slot;s.activation=++id;
   if(slot==='Q')q++;if(slot==='E')e++;
   if(slot==='AA'){aa++;last=s.now;armed=false;s.basicAttack()}
   else {armed=true;s.kit.actions[slot](s,{do:slot,bolts:mode==='half'?5:10})}
   s.runUntil(Math.min(time,s.busyUntil));
 };
 try{
   cast('E');cast('Q');
   if(burst){
     if(near)cast('AA');
     if(mode==='ult'){s.runUntil(1.55);if(s.target.damageTaken<hp)cast('R')}
     s.runUntil(time);
   }
   while(s.now<time-1e-6&&!s.over&&id<100){
     if((dps||mode==='fight')&&!w&&s.now>=2){w=true;cast('W');continue}
     if(mode==='fight'&&!r&&s.now>=10&&s.counters.Overwhelm?.at(-1)?.v){r=true;cast('R');continue}
     const available=['E','Q'].filter(x=>s.mana>=s.manaCost(x));
     const slot=available.find(x=>s.cooldownUntil[x]<=s.now+1e-6);
     if(slot){cast(slot);continue}
     const next=Math.min(time,(dps||mode==='fight')&&!w?2:Infinity,mode==='fight'&&!r?(s.now<10?10:s.now+.1):Infinity,...available.map(x=>s.cooldownUntil[x]));
     const at=near&&mode!=='noAA'&&(armed||gap===0)?Math.max(s.now,s.nextAttackAt,gap===Infinity?(aa?Infinity:0):last+gap):Infinity;
     // The last Q explosion can advance the next cast while waiting.
     if(at+.32<=next&&at<=s.now+1e-7){cast('AA');continue}
     s.runUntil(Math.min(next,s.nextEvent(),at+.32<=next?at:Infinity));
   }
 }catch(err){if(!(err instanceof FightOver))throw err}
 assert(id<100);s.finish();
 assert(!s.warnings.length&&!s.build.warnings.length,JSON.stringify([ids,distance,mode,s.warnings,s.build.warnings]));
 const shield=s.shields.find(x=>x.key==='item:3040');
 const d=t=>s.damages.reduce((a,x)=>a+(x.t<=t?x.final:0),0);
 if(dps)return {alive:s.diedAt===null&&s.minHp>=1,shield:round(shield?.amount??0),used:round(shield?.absorbed??0),damage:round(d(time)),low:round(s.minHp)};
 const kill=s.damages.find(x=>x.hpAfter<=0)?.t??null;
 if(burst)return {...meta,damage:round(d(time)),kill,active:round(Math.max(...s.statSamples.map(x=>x.stats.moveSpeed)))};
 const avg=(start,end)=>round(Array.from({length:2*(end-start)+1},(_,i)=>d(start+i/2)/(start+i/2)).reduce((a,b)=>a+b)/(2*(end-start)+1));
 return {short:avg(5,10),long:avg(10,20),d20:round(d(20)/20),q,e,aa,kill,spent:round(s.manaSpent),procs:s.damages.filter(x=>['item:2510','item:3100'].includes(x.key)).length};
}
function measure(j){
 const row={...j,cost:j.ids.slice(0,-1).reduce((a,i)=>a+data.items[i].price.total,0)};
 for(const distance of [900,500]){
   const gap=1.5,sim=opts=>run(j,distance,{gap,...opts});
   const x=row[distance]={};
   for(const mode of ['trade','ult','dps','half','tank','group','fight'])x[mode]=sim({mode});
   if(distance===500)for(const g of [Infinity,10,5,0])x['gap'+g]=sim({gap:g});
   if(distance===500)x.noAA=sim({mode:'noAA'});
   if(j.stage==='two')x.pressure=sim({dps:420});
   function limit(noShield){
     let lo=0,hi=1800;
     while(hi-lo>1){let dps=Math.floor((hi+lo)/2);if(sim({dps,noShield}).alive)lo=dps;else hi=dps}
     assert(lo&&hi<1800);return {limit:lo,...sim({dps:lo,noShield})};
   }
   x.def=limit(false);
   if(j.ids.includes(3040)&&j.stage!=='full')x.off=limit(true);
 }
 return row;
}
const jobs=[],flex=[4629,4628,6653,3100,2510,4646,3150,4633,4645];
function add(stage,...ids){jobs.push({stage,ids:[...ids,['one','two'].includes(stage)?3020:3175]})}
for(const a of [3003,3040,2503])add('one',a);
for(const a of [3040,2503])for(const b of flex){
 add('two',a,b);
 for(const c of [3089,3135,3137])add('three',a,b,c);
 for(const p of [3135,3137])for(const c of flex)if(c>b&&!(b===2510&&c===3100))add('full',a,b,3089,p,c);
}
if(isMainThread){
 const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,k)=>k%10===i)});
  w.once('message',resolve);w.once('error',reject);
 })))).flat();
 for(const r of rows)for(const distance of [500,900]){
   const x=r[distance];
   assert(x.def.alive&&x.def.limit>0&&x.dps.aa===(distance===900?0:x.dps.aa));
   if(r.ids.includes(3040))assert(x.def.used>0&&(!x.off||x.off.limit<x.def.limit));
 }
 console.log(rows.length);
 writeFileSync('../reports/mel/range.json',JSON.stringify(rows));
}else parentPort.postMessage(workerData.map(measure));
