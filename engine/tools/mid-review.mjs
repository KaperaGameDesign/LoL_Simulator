import * as Mel from './mel.mjs';
import * as Azir from './azir.mjs';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
const data=loadGameData(),cards=loadEffectCards(),champs={Mel:loadChampion('Mel'),Azir:loadChampion('Azir')};
function start(j,target){
  const {alias,stage,ids,wMax}=j,m=alias==='Mel',mod=m?Mel:Azir;
  const {level,minute,ranks,quest,legend,tear}=j.early??mod.stages[stage];
  const [hp,armor,mr]=target;
  // Retain the historical Q-max control for the level 9 comparison.
  const s=new Sim(data,cards,{champion:champs[alias],level,minute,ranks:wMax===false?{...ranks,Q:5,W:2}:ranks,quest:quest?'mid':undefined,
    items:ids.map(i=>i===3003&&stage!=='one'?3040:i),runes:j.page??mod.PAGE,
    state:{'rune:9104':{legend},'rune:9105':{legend},'item:3003':{charged:tear??0}}},
    KITS[alias],[{hp,armor,mr,champion:true}],{endOnKill:false,distance:m?850:500,movement:'approach',assumeNearby:false,crit:'expected'});
  installProcs(s);s.deadline=35;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start?.(s);
  return s;
}
function fight(j,target,mode){
  const s=start(j,target),m=j.alias==='Mel';
  const cast=(slot,bolts)=>{
    s.currentAction=slot;s.activation=++id;
    if(m&&slot==='AA')s.basicAttack();else s.kit.actions[slot](s,{do:slot,bolts});
    s.runUntil(s.busyUntil);
  };
  let id=0;
  try{
    if(m){
      if(mode==='e')cast('E');
      else if(mode==='chain'){
        for(let i=0;i<3;i++){
          if(i){s.runUntil(s.now+1.5);s.runUntil(s.cooldownUntil.Q+.3)}
          cast('Q',5);
        }
      }else{
        if(mode!=='q'&&mode!=='half')cast('E');
        cast('Q',mode==='half'?5:undefined);
        if(mode==='finish'||mode==='aa'){s.runUntil(1.05);cast('AA')}
        if(mode==='finish'||mode==='ult'){s.runUntil(Math.max(s.now,1.5));cast('R')}
      }
      s.runUntil(s.now+3.8);
    }else if(mode==='reposition'){
      cast('W');cast('AA');cast('Q');cast('AA');s.runUntil(s.now+3);
    }else if(mode==='short'||mode==='single'){
      cast('W');cast('Q');cast('AA');if(mode==='short')cast('AA');s.runUntil(s.now+3);
    }else{
      s.deadline=10;
      while(s.now<10-1e-6&&id<100){
        if(mode==='broken'&&((s.now>=2&&s.now<4)||(s.now>=6&&s.now<8))){s.runUntil(s.now<4?4:8);continue}
        const w=s.cooldownUntil.W??0,q=s.cooldownUntil.Q??0;
        if(w<=s.now+1e-6&&(mode!=='reserve'||!id)){cast('W');continue}
        if(q<=s.now+1e-6){cast('Q');continue}
        if(s.nextAttackAt<=s.now+1e-6){cast('AA');continue}
        s.runUntil(Math.min(10,mode==='reserve'?Infinity:w,q,s.nextAttackAt));
      }
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  s.finish();assert(!s.warnings.length&&!s.build.warnings.length,JSON.stringify([j,s.warnings,s.build.warnings]));
  const shots=s.damages,kill=shots.find(x=>x.hpAfter<=0)?.t;
  const d=t=>Math.round(shots.reduce((a,x)=>a+(x.t<=t?x.final:0),0));
  return {damage:d(35),kill:kill??null,aa:shots.filter(x=>/Sand Soldiers?$/.test(x.label)||x.label==='AA').length,
    avg:Math.round([5,6,7,8,9,10].reduce((a,t)=>a+d(t)/t,0)/6),spent:Math.round(s.manaSpent),
    ...(j.debug?{trace:shots.map(x=>[x.t,x.label,Math.round(x.final)])}:{})};
}
function cadence(j){
  const s=start(j,[5000,100,60]),base=s.spell('Q').cooldown[s.rank('Q')],refund=s.calc('Q','CDRefundChampHit');
  const ah=s.haste('Q'),interval=.35+s.cooldownOf('Q')-refund;
  return {base,refund,ah,interval,need:Math.ceil(100*base/(4.5-.35+refund)-100)};
}
function measure(j){
  const m=j.alias==='Mel',st=(m?Mel:Azir).stages[j.stage],{soft,tough}=st;
  const row={...j,items:j.ids.map(i=>data.items[i].name),cost:j.ids.reduce((a,i)=>a+data.items[i].price.total,0)};
  if(m)Object.assign(row,cadence(j));
  for(const key of m?['half','q','eq','aa','ult','finish','chain','heavy','tankChain','tankFinish']:['single','short','continuous','reserve','broken','heavy','kill']){
    const target=['single','short','kill'].includes(key)?soft:key==='heavy'||key.startsWith('tank')?tough:m?soft:(st.tank??tough);
    const mode={heavy:m?'eq':'continuous',tankChain:'chain',tankFinish:'finish'}[key]??key;
    row[key]=fight(j,target,mode);
  }
  if(m)row.e=fight(j,soft,'e');
  else {
    row.reposition=fight(j,soft,'reposition');
    if(j.stage==='full'&&j.ids.includes(3135)&&j.ids.includes(4645)){
      row.grid=[];
      for(const hp of [4500,5500,6500,7500])for(const mr of [90,150,210])for(const mode of ['continuous','broken','reserve']){
        const {kill,damage}=fight(j,[hp,180,mr],mode);
        row.grid.push({hp,mr,mode,kill,damage});
      }
    }
  }
  return row;
}
const jobs=[];
function add(alias,stage,items,opts={}){
  const j={alias,stage,ids:[...items,opts.boot??(['one','two'].includes(stage)?3020:3175)],...opts};
  if(!jobs.some(x=>JSON.stringify(x)===JSON.stringify(j)))jobs.push(j);
}
const pen=[3135,3137,8010],flex=[4645,4646,3100,2510,3150,4633,4629,6653,4628,3157,3102,3116];
for(const i of [6655,2503])for(const shard of [5007,5008])add('Mel','one',[i],{page:Mel.PAGE.map(x=>x===5005?shard:x)});
for(const a of [6655,2503,3003,3118,4646,3100,6653,4628,4629,4645]){
  add('Mel','one',[a]);
  if(![6655,2503,3003,3118].includes(a))continue;
  for(const b of [...flex,...pen,3089]){
    add('Mel','two',[a,b]);
    for(const c of [3089,3135,4645,4646,3137])if(c!==b&&!(pen.includes(b)&&pen.includes(c)))add('Mel','three',[a,b,c]);
  }
  for(const p of pen)for(const b of flex)for(const c of flex)if(c>b&&!(b===2510&&c===3100))add('Mel','full',[a,3089,p,b,c]);
}
for(const a of [3115,3100,2510,3089,6655,2503,4645,3124,4633,3150,6653,4646]){
  for(const wMax of [false,true])add('Azir','one',[a],{wMax});
  if(![3115,3100,2510,3089].includes(a))continue;
  for(const b of [...flex,...pen,3089,3124]){
    if(a===b||[a,b].every(i=>[3100,2510].includes(i)))continue;
    add('Azir','two',[a,b]);
    for(const c of [3089,3135,4645,3137])if(![a,b].includes(c)&&!(pen.includes(b)&&pen.includes(c)))add('Azir','three',[a,b,c]);
  }
}
for(const p of pen)for(const b of [...flex,3124])for(const c of [...flex,3124])if(c>b&&!(b===2510&&c===3100))add('Azir','full',[3115,3089,p,b,c]);
for(const boot of [3170,3171,3172,3175]){
  add('Mel','full',[6655,3089,3135,4645,4646],{boot});
  add('Azir','full',[3115,3089,3135,4645,2510],{boot});
}
for(const i of [3100,2510,4646,3124,6653,3150])add('Azir','full',[4646===i?3100:4646,3089,3135,4645,i]);
if(isMainThread){
  for(let rank=1;rank<=5;rank++){
    const level=2*rank-1,early={level,minute:level+2,legend:0,ranks:{Q:rank,E:+(rank>1),W:Math.max(0,rank-2-Number(level>=6)),R:+(level>=6)}};
    console.log(rank,cadence({alias:'Mel',early,ids:[]}));
  }
  if(process.argv[2]==='demo'){
    for(const alias of ['Mel','Azir'])console.log(fight({alias,stage:'full',ids:[3175],debug:true},[20000,100,60],alias==='Mel'?'finish':'continuous'));
  }else{
    console.log(jobs.length);
    const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,k)=>k%10===i)});
      w.once('message',resolve);w.once('error',reject);
    })))).flat();
    for(const alias of ['Mel','Azir'])writeFileSync('../reports/'+alias.toLowerCase()+'/review.json',JSON.stringify(rows.filter(x=>x.alias===alias)));
  }
}else parentPort.postMessage(workerData.map(measure));
