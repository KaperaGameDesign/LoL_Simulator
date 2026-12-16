import {PAGE,stages,legal} from './azir.mjs';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Azir');
const levels={...stages,
 four:{...stages.full,level:17,minute:29,ranks:{Q:5,W:5,E:4,R:3},soft:[3000,90,55],tough:[4900,185,135]}};
const round=Math.round;
function fight({stage,ids},mode,target){
  const st=levels[stage],{level,minute,ranks,quest,legend}=st;
  assert.equal(ranks.W,5);
  const [hp,armor,mr]=target;
  const s=new Sim(data,cards,{champion,level,minute,ranks,quest:quest?'mid':undefined,items:ids,runes:PAGE,state:{'rune:9104':{legend}}},
    KITS.Azir,[{hp,armor,mr,champion:true}],{endOnKill:false,distance:500,movement:'stand',assumeNearby:false,crit:'expected'});
  installProcs(s);s.deadline=20;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start?.(s);
  const meta={hp:round(s.stat('hp')),ms:round(s.stat('moveSpeed')),as:+s.stat('attackSpeed').toFixed(3),ap:round(s.stat('ap'))};
  const poke=Array.isArray(mode),all=mode==='all';
  let id=0,end=0,oom=false;
  const cast=slot=>{
    s.currentAction=slot;s.activation=++id;
    s.kit.actions[slot](s,{do:slot,hit:true});
    s.runUntil(Math.min(20,s.busyUntil));
  };
  // Refill a killed dummy between events. Keep per-target cooldowns and stacks.
  if(!poke)for(let i=1;i<=400;i++)s.at(i/20,()=>{if(s.target.damageTaken>=hp)s.target.damageTaken=0});
  try{
    if(poke||all){
      for(const slot of poke?mode:['W','E','Q','R','W','AA','AA'])cast(slot);
      end=s.now;
    }
    if(poke)s.runUntil(end+3.5);
    else while(s.now<20-1e-6&&id<180){
      const available=['W','Q'].filter(x=>{
        if((s.cooldownUntil[x]??0)<=s.now+1e-6&&s.mana<s.manaCost(x))oom=true;
        return s.mana>=s.manaCost(x)&&(x==='W'||s.kit.sustainedReady(s,'Q')===0);
      });
      const slot=available.find(x=>(s.cooldownUntil[x]??0)<=s.now+1e-6);
      if(slot){cast(slot);continue}
      if(s.nextAttackAt<=s.now+1e-6){cast('AA');continue}
      s.runUntil(Math.min(20,s.nextAttackAt,...available.map(x=>s.cooldownUntil[x])));
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  s.finish();assert(id<180&&!s.warnings.length&&!s.build.warnings.length,JSON.stringify([stage,ids,mode,s.warnings,s.build.warnings]));
  const shots=s.damages,stabs=shots.filter(x=>/Sand Soldiers?$/.test(x.label));
  const dmg=t=>shots.reduce((a,x)=>a+(x.t<=t+1e-6?x.final:0),0);
  if(poke){
    assert.equal(stabs.length,mode.filter(x=>x==='AA').length);
    assert(stabs.every(x=>x.label.startsWith(String(mode.filter(x=>x==='W').length))));
    return round(dmg(20));
  }
  const rate=(a,b)=>round(Array.from({length:2*(b-a)+1},(_,i)=>dmg(a+i*.5)/(a+i*.5)).reduce((x,y)=>x+y)/(2*(b-a)+1));
  if(all)assert(stabs[1].label.startsWith('2')&&shots.some(x=>x.label==='Shifting Sands'));
  return {...meta,short:rate(5,10),long:rate(10,20),d20:round(dmg(20)/20),aa:stabs.length,oom,spent:round(s.manaSpent),
    procs:shots.filter(x=>x.key==='item:2510'||x.key==='item:3100').length,
    kill:shots.find(x=>x.hpAfter<=0)?.t??null,...(all?{burst:round(dmg(stabs[1].t)),end:stabs[1].t,extended:round(dmg(5))}:{})};
}
function measure(j){
 const st=levels[j.stage],r={...j,gold:j.ids.slice(1,-1).reduce((a,i)=>a+data.items[i].price.total,0)};
 r.poke=[['W','Q','AA'],['W','Q','AA','AA'],['W','W','Q','AA'],['W','W','Q','AA','AA']].map(seq=>fight(j,seq,st.soft));
 r.all=fight(j,'all',st.tough);
 if(j.stage==='two'&&[3089,3135].includes(j.ids[1])){
   r.mr=[];
   for(let mr=40;mr<=140;mr+=2){
     const t=[3600,130,mr],{short,long}=fight(j,'dps',t);
     r.mr.push({mr,short,long,burst:fight(j,'all',t).burst,poke:fight(j,['W','Q','AA'],t)});
   }
 }
 for(const k of ['soft','tough','tank'])r[k]=fight(j,'dps',k==='tank'?(st.tank??[st.tough[0]+1600,240,st.tough[2]+65]):st[k]);
 return r;
}
const jobs=[],pool=[3089,3100,2510,4645,4646,3135,3137,8010,3150,3102,3157,6653,3124,4633,4628,4629];
function add(stage,items,first=3115){jobs.push({stage,ids:[first,...items,['one','two'].includes(stage)?3020:3175]})}
for(const i of [3115,3100,2510,6655,3089])add('one',[],i);
for(const v of [[1058,1058],[1058,1058,1052],[1058,1058,1052,1052]])add('two',v);
function choose(items,start){
 if(!legal(items))return;
 if(items.length>0&& (items.length<3||items.includes(3089)||items.includes(3100)||items.includes(2510))) {
   if(items.length<4||items.some(x=>[3135,3137,8010].includes(x)))add(['','two','three','four','full'][items.length],items);
 }
 if(items.length<4)for(let i=start;i<pool.length;i++)choose([...items,pool[i]],i+1);
}
choose([],0);
if(isMainThread){
 console.log(jobs.length);
 const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,k)=>k%10===i)});
  w.once('message',resolve);w.once('error',reject);
 })))).flat();
 for(const stage in levels){
   const set=rows.filter(x=>x.stage===stage&&x.ids.length===['one','two','three','four','full'].indexOf(stage)+2);
   for(const r of set){
     const avg=k=>['soft','tough','tank'].reduce((a,t)=>a+r[t][k]/3,0);
     r.metrics=[r.poke.reduce((a,x)=>a+x/4,0),r.all.burst,avg('short'),avg('long')];
   }
   const max=[0,1,2,3].map(i=>Math.max(...set.map(x=>x.metrics[i])));
   for(const r of set)r.score=r.metrics.reduce((a,x,i)=>a+x/max[i]*[20,20,35,25][i],0);
 }
 writeFileSync('../reports/azir/windows.json',JSON.stringify(rows));
}else parentPort.postMessage(workerData.map(measure));
