// From engine: node --experimental-strip-types --no-warnings tools/azir.mjs path|screen|final|extras|demo
// Azir mid: poke, sustained W + Q + AA, and the E + Q + R all-in. Method: reports/azir/README.md.
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver,ActionSkipped} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';

const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Azir'),dir='../reports/azir/';
export const NASHOR=3115,SORCS=3020,SPELLSLINGER=3175;
// Legendary AP items considered after Nashor's Tooth.
export const pool=[3100,2510,3089,4645,3135,3137,8010,3102,3157,4628,6653,3116,4646,4633,4629,6655,2503,3118,3152];
const groups=[[3135,3137,8010],[3100,2510]];
export const legal=ids=>new Set(ids).size===ids.length&&groups.every(g=>g.filter(x=>ids.includes(x)).length<=1);
export const name=id=>data.items[id].name;
// Press the Attack, Presence of Mind, Legend: Alacrity, Cut Down, Absolute Focus, Gathering Storm; attack speed, adaptive, scaling HP.
export const PAGE=[8005,8009,9104,8017,8233,8236,5005,5008,5001];
// Level, minute, W-first ranks, completed mid quest, and the enemies of that stage: [HP, armor, MR].
export const stages={
  one:{level:9,minute:13,ranks:{Q:2,W:5,E:1,R:1},legend:5,soft:[1900,55,38],tough:[2700,90,60]},
  two:{level:13,minute:19,ranks:{Q:5,W:5,E:1,R:2},legend:10,soft:[2400,70,45],tough:[3600,130,90]},
  three:{level:15,minute:25,ranks:{Q:5,W:5,E:3,R:2},legend:10,quest:true,soft:[2800,80,50],tough:[4400,170,120]},
  full:{level:18,minute:32,ranks:{Q:5,W:5,E:5,R:3},legend:10,quest:true,soft:[3200,90,60],tough:[5200,200,150],tank:[8000,280,220]},
};
const COMBOS={
  poke1:['W','Q','AA'],
  poke2:['W','W','Q','AA','AA'],
  allin:['W','E','Q','R','W','AA','AA'],
};

/**
 * One fight. `plan`: poke1 / poke2 (the listed actions only), sustained (W on every charge, Q on cooldown, AA
 * otherwise), allin (the combo, then the sustained loop until `time`).
 * The enemy keeps its real HP, so effects that read it stay honest. With `respawn` an identical enemy steps in
 * when one dies, which lets a 10 s damage rate be measured without an oversized dummy.
 */
export function fight(ids,stageName,plan,opts={}){
  const stage=stages[stageName];
  const {target='soft',time=10,runes=PAGE,dps=0,gw=false,n=1,trace=false,respawn=false}=opts;
  const [thp,armor,mr]=Array.isArray(target)?target:stage[target];
  const s=new Sim(data,cards,{champion,level:stage.level,minute:stage.minute,quest:stage.quest?'mid':undefined,ranks:stage.ranks,items:ids,runes,
    state:{'rune:9104':{legend:stage.legend},'rune:9105':{legend:stage.legend},'rune:8226':{mana:250},...opts.state}},
    KITS.Azir,Array.from({length:n},()=>({hp:thp,armor,mr,champion:true})),
    {endOnKill:false,assumeNearby:false,crit:'expected',movement:'stand',distance:500,grievous:gw});
  installProcs(s);
  s.deadline=time;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start?.(s);
  const st=s.statSamples[0].stats;
  // Incoming pressure: 35% basic attacks (one a second), 25% other physical, 40% magic in quarter-second pulses.
  if(dps){
    for(let i=1;i<=time*4;i++)s.at(i/4,()=>{
      s.takeDamage('physical',dps*.25/4);
      if(!s.over)s.takeDamage('magic',dps*.4/4);
    });
    for(let t=.5;t<=time;t+=1)s.at(t,()=>s.takeDamage('physical',dps*.35,true));
  }
  let id=0,oom=0,kills=0;
  const revive=()=>{if(respawn)for(const x of s.targets)if(x.damageTaken>=x.maxHp){x.damageTaken=0;if(x.id===0)kills++}};
  const casts=[];
  const cast=slot=>{
    if(trace)casts.push([+s.now.toFixed(3),slot]);
    s.currentAction=slot;s.activation=id++;
    try{s.kit.actions[slot](s,{do:slot,targets:n})}catch(e){if(!(e instanceof ActionSkipped))throw e}
    s.runUntil(Math.min(time,s.busyUntil));revive();
    if(s.over||s.now>=time-1e-6)throw new FightOver();
  };
  const ready=slot=>(s.cooldownUntil[slot]??0)<=s.now+1e-6;
  const afford=slot=>{const ok=s.mana>=s.manaCost(slot);if(!ok)oom++;return ok};
  const soldiers=()=>s.kit.sustainedReady(s,'Q')===0;
  try{
    for(const slot of COMBOS[plan]??[])cast(slot);
    if(plan==='sustained'||plan==='allin')while(!s.over&&s.now<time-1e-6&&id<200){
      if(ready('W')&&afford('W')){cast('W');continue}
      if(soldiers()&&ready('Q')&&afford('Q')){cast('Q');continue}
      if(s.nextAttackAt<=s.now+1e-6){cast('AA');continue}
      const next=Math.min(s.nextAttackAt,...['W','Q'].map(x=>s.cooldownUntil[x]??0).filter(t=>t>s.now+1e-6));
      s.runUntil(Math.min(time,next));revive();
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  assert(id<200);
  // Poke: let the last hits and short burns land.
  s.runUntil(COMBOS[plan]&&plan!=='allin'?Math.min(time,s.now+3):time);s.finish();
  const warnings=[...s.warnings,...s.build.warnings].filter(w=>!/action skipped/.test(w));
  assert(!warnings.length,JSON.stringify([ids,warnings]));
  const shots=s.damages.filter(x=>x.target===0),sum=xs=>xs.reduce((a,x)=>a+x,0),round=Math.round;
  const upTo=t=>sum(shots.filter(x=>x.t<=t+1e-6).map(x=>x.final));
  const kill=shots.find(x=>x.hpAfter<=0)?.t??null;
  const r={ap:round(s.stat('ap')),hp:round(st.hp),ehp:round(st.hp/(.6/(1+st.armor/100)+.4/(1+st.mr/100))),as:+st.attackSpeed.toFixed(3),
    damage:round(sum(shots.map(x=>x.final))),kill:kill===null?null:+kill.toFixed(2),
    kills,aa:shots.filter(x=>x.label==='AA'||/Sand Soldiers?$/.test(x.label)).length,q:shots.filter(x=>x.slot==='Q').length,
    spent:round(s.manaSpent),oom,low:round(s.minHp),dead:s.diedAt,heal:round(sum(s.heals.filter(h=>h.kind!=='regen'&&!h.ally).map(h=>h.effective))),shield:round(s.absorbed)};
  if(plan==='sustained')r.dps=round(sum([5,6,7,8,9,10].filter(t=>t<=time).map(t=>upTo(t)/t))/[5,6,7,8,9,10].filter(t=>t<=time).length);
  if(plan==='allin'){
    // The combo itself: up to the second attack after the second soldier.
    const stabs=shots.filter(x=>x.label==='AA'||/Sand Soldiers?$/.test(x.label));
    r.combo=round(upTo(stabs[1]?.t??time));r.comboTime=+(stabs[1]?.t??time).toFixed(2);
  }
  if(trace)Object.assign(r,{casts,trace:s.damages.map(x=>[+x.t.toFixed(2),x.label,round(x.final)])});
  return r;
}
/** Everything measured for one build at one stage. */
export function measure({ids,stage,runes,limit,wide}){
  const o={runes},st=stages[stage];
  const rate=(target,more)=>fight(ids,stage,'sustained',{...o,target,respawn:true,...more});
  const soft=rate('soft'),tough=rate('tough'),combo=fight(ids,stage,'allin',{...o,target:'tough',time:8});
  const row={ids,stage,ap:soft.ap,hp:soft.hp,ehp:soft.ehp,as:soft.as,
    poke1:fight(ids,stage,'poke1',o).damage,poke2:fight(ids,stage,'poke2',o).damage,
    combo:combo.combo,comboTime:combo.comboTime,
    // All-in until the kill, and the W + Q + AA pattern alone.
    killSoft:fight(ids,stage,'allin',{...o,time:12}).kill,killTough:fight(ids,stage,'allin',{...o,target:'tough',time:15}).kill,
    dpsSoft:soft.dps,dpsTough:tough.dps,ttkTough:fight(ids,stage,'sustained',{...o,target:'tough',time:15}).kill,
    aa:tough.aa,q:tough.q,spent:tough.spent,oom:tough.oom};
  if(st.tank){row.dpsTank=rate('tank').dps;row.ttkTank=fight(ids,stage,'sustained',{...o,target:'tank',time:20}).kill}
  if(wide){
    row.pair=rate('tough',{n:2}).dps;
    row.heal=rate('tough',{dps:600}).heal;row.healGw=rate('tough',{dps:600,gw:true}).heal;
  }
  if(limit){
    // The highest incoming DPS survived through 8 s of the sustained pattern.
    let lo=0,hi=4000;
    while(hi-lo>8){
      const m=(lo+hi)/2,r=rate('tough',{time:8,dps:m});
      if(r.dead!==null||r.low<1)hi=m;else lo=m;
    }
    row.limit=Math.round(lo);
  }
  return row;
}
export async function parallel(jobs,file=import.meta.url){
  let next=0;const rows=[];
  await Promise.all(Array.from({length:12},()=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(file));
    function send(){
      if(next>=jobs.length){worker.terminate();resolve();return}
      const i=next;next+=4;
      worker.once('message',xs=>{xs.forEach((v,j)=>rows[i+j]={...jobs[i+j],...v});send()});
      worker.postMessage(jobs.slice(i,i+4));
    }
    worker.on('error',reject);send();
  })));
  return rows;
}
function* choose(k,start=0,picked=[]){
  if(picked.length===k){yield picked;return}
  for(let i=start;i<pool.length;i++)yield* choose(k,i+1,[...picked,pool[i]]);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
if(!isMainThread)parentPort.on('message',batch=>parentPort.postMessage(batch.map(measure)));
else{
  mkdirSync(dir,{recursive:true});
  const mode=process.argv[2],jobs=[];
  if(mode==='demo'){
    for(const plan of ['poke1','poke2','sustained','allin'])console.log(plan,JSON.stringify(fight([NASHOR,3089,SORCS],'two',plan,{trace:true,time:8})));
    process.exit();
  }
  if(mode==='path'){
    // First item, then the second and third after Nashor's Tooth.
    for(const x of [NASHOR,...pool])jobs.push({ids:[x,SORCS],stage:'one',limit:true,group:'first'});
    for(const x of pool)jobs.push({ids:[NASHOR,x,SORCS],stage:'two',limit:true,group:'second'});
    for(const [a,b] of choose(2))if(legal([a,b]))jobs.push({ids:[NASHOR,a,b,SPELLSLINGER],stage:'three',limit:true,group:'third'});
    // The same purchases with the first item swapped out, to price Nashor's Tooth itself.
    for(const first of [3100,2510,4645,6655,2503])for(const x of [3089,4645,3100,NASHOR])if(first!==x)jobs.push({ids:[first,x,SORCS],stage:'two',limit:true,group:'noNashorFirst'});
  }else if(mode==='screen'){
    for(const four of choose(4))if(legal(four))jobs.push({ids:[NASHOR,...four,SPELLSLINGER],stage:'full'});
  }else if(mode==='final'){
    const {rows}=JSON.parse(readFileSync(dir+'screen.json')),sets=new Map();
    const add=ids=>sets.set([...ids].sort().join(),ids);
    const max=k=>Math.max(...rows.map(r=>r[k]));
    const m={combo:max('combo'),dpsSoft:max('dpsSoft'),dpsTough:max('dpsTough'),poke2:max('poke2'),ehp:max('ehp')};
    const scores=[r=>r.combo,r=>r.dpsTough,r=>r.dpsSoft,r=>r.poke2,r=>r.ttkSoft===null?-99:-r.ttkSoft,
      r=>r.combo/m.combo+r.dpsTough/m.dpsTough+r.poke2/m.poke2,
      r=>(r.combo/m.combo+r.dpsTough/m.dpsTough)*(r.ehp/m.ehp)**.5,
      r=>(r.combo/m.combo+r.dpsTough/m.dpsTough)*(r.ehp/m.ehp)];
    for(const score of scores)[...rows].sort((a,b)=>score(b)-score(a)).slice(0,12).forEach(r=>add(r.ids));
    // Every item's best build by the balanced score, so each one is represented.
    for(const x of pool)add([...rows].filter(r=>r.ids.includes(x)).sort((a,b)=>scores[5](b)-scores[5](a))[0].ids);
    for(const ids of sets.values())jobs.push({ids,stage:'full',limit:true,wide:true});
  }else if(mode==='extras'){
    // Runes and boots on the common three-item and full builds.
    const builds={three:[NASHOR,3089,4645],full:[NASHOR,3089,4645,3135,3157]};
    const swap=(i,x)=>PAGE.map((r,k)=>k===i?x:r);
    const pages={base:PAGE,'Lethal Tempo':swap(0,8008),'Fleet Footwork':swap(0,8021),Conqueror:swap(0,8010),
      'Hail of Blades':[9923,8009,9104,8233,8236,...PAGE.slice(6)].slice(0,9),
      'Coup de Grace':swap(3,8014),'Last Stand':swap(3,8299),'Legend: Haste':swap(2,9105),Triumph:swap(1,9111),'Absorb Life':swap(1,9101),
      'Manaflow + Scorch':[...PAGE.slice(0,4),8226,8237,...PAGE.slice(6)],'Transcendence + Gathering Storm':[...PAGE.slice(0,4),8210,8236,...PAGE.slice(6)],
      'Adaptive instead of attack speed':[...PAGE.slice(0,6),5008,5008,5001]};
    // A keystone from another tree needs its own page: Sorcery primary with Precision secondary.
    const sorcery=k=>[k,8226,8210,8236,8009,9104,5005,5008,5001];
    Object.assign(pages,{'Arcane Comet (Sorcery primary)':sorcery(8229),'Summon Aery (Sorcery primary)':sorcery(8214),'Electrocute (Domination primary)':[8112,8139,8138,8135,8009,9104,5005,5008,5001]});
    for(const [stage,items] of Object.entries(builds)){
      for(const [page,runes] of Object.entries(pages))jobs.push({ids:[...items,SPELLSLINGER],stage,runes,limit:true,wide:true,group:'runes',page});
      for(const boot of [SPELLSLINGER,3171,3170,3173,3174,3172])jobs.push({ids:[...items,boot],stage,limit:true,wide:true,group:'boots',boot});
    }
    for(const boot of [3020,3158,3009,3111,3006])jobs.push({ids:[NASHOR,boot],stage:'one',limit:true,group:'boots',boot});
  }else throw Error('mode');
  console.log(jobs.length,'builds');
  const rows=await parallel(jobs);
  writeFileSync(dir+mode+'.json',JSON.stringify({stages,page:PAGE,names:Object.fromEntries([NASHOR,...pool,3020,3158,3009,3111,3006,3175,3171,3170,3173,3174,3172].map(i=>[i,name(i)])),rows}));
}
}
