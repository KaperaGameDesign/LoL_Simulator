// From engine: node --experimental-strip-types --no-warnings tools/mel.mjs path|screen|final|extras|demo
// Mel mid: poke, the E + Q + AA + W + AA + R all-in and a longer Q + E + AA fight. Method: reports/mel/README.md.
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver,ActionSkipped} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';

const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Mel'),dir='../reports/mel/';
export const SORCS=3020,SPELLSLINGER=3175,TEAR=3003,SERAPH=3040;
// Legendary AP items sold on Summoner's Rift. Archangel's Staff stands for Seraph's Embrace once it is charged.
export const pool=[6655,2503,3003,3118,6657,4645,4646,4628,4629,3089,3135,3137,8010,6653,3100,2510,3150,3157,3102,3116,4633,3152,3165];
const groups=[[3135,3137,8010],[3100,2510],[6655,2503,3118]];
export const legal=ids=>new Set(ids).size===ids.length&&groups.every(g=>g.filter(x=>ids.includes(x)).length<=1);
export const name=id=>data.items[id].name;
// Stormraider's Surge, Axiom Arcanist, Celerity, Gathering Storm, Legend: Haste, Cut Down; attack speed, move speed, health.
export const PAGE=[8230,8224,8234,8236,9105,8017,5005,5010,5011];
// Level, minute, ranks (Q, E, W), Tear and Rod of Ages progress, mid quest, and the enemies of that stage: [HP, armor, MR].
export const stages={
  one:{level:9,minute:13,ranks:{Q:5,W:1,E:2,R:1},legend:5,tear:200,roa:3,soft:[1900,55,38],tough:[2700,90,60]},
  two:{level:13,minute:19,ranks:{Q:5,W:1,E:5,R:2},legend:10,seraph:true,roa:8,soft:[2400,70,45],tough:[3600,130,90]},
  three:{level:15,minute:25,ranks:{Q:5,W:3,E:5,R:2},legend:10,seraph:true,roa:10,quest:true,soft:[2800,80,50],tough:[4400,170,120]},
  full:{level:18,minute:32,ranks:{Q:5,W:5,E:5,R:3},legend:10,seraph:true,roa:10,quest:true,soft:[3200,90,60],tough:[5200,200,150],tank:[8000,280,220]},
};
const COMBOS={
  poke:['Q','AA'],
  trade:['E','Q','AA'],
  combo:['E','Q','AA','W','AA','R'],
};

/**
 * One fight. `plan`: poke (Q, AA), trade (E, Q, AA), combo (E, Q, AA, W, AA, R), sustained (nothing first).
 * With `loop` Mel then casts Q and E on cooldown and attacks in between until `time`; `shield` adds W when ready.
 * The enemy keeps its real HP, so Overwhelm's execute and effects that read HP stay honest. With `respawn` an
 * identical enemy steps in when one dies, which lets a 10 s damage rate be measured without an oversized dummy.
 */
export function fight(ids,stageName,plan,opts={}){
  const stage=stages[stageName];
  const {target='soft',time=10,runes=PAGE,dps=0,gw=false,n=1,trace=false,respawn=false,loop=plan==='sustained',shield=false}=opts;
  const [thp,armor,mr]=Array.isArray(target)?target:stage[target];
  const items=ids.map(i=>i===TEAR&&stage.seraph?SERAPH:i);
  const s=new Sim(data,cards,{champion,level:stage.level,minute:stage.minute,quest:stage.quest?'mid':undefined,ranks:stage.ranks,items,runes,
    state:{'rune:9104':{legend:stage.legend},'rune:9105':{legend:stage.legend},'rune:8226':{mana:250},'item:3003':{charged:stage.tear??0},'item:6657':{stacks:stage.roa},...opts.state}},
    KITS.Mel,Array.from({length:n},()=>({hp:thp,armor,mr,champion:true})),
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
    try{if(slot==='AA')s.basicAttack();else s.kit.actions[slot](s,{do:slot,targets:n})}catch(e){if(!(e instanceof ActionSkipped))throw e}
    s.runUntil(Math.min(time,s.busyUntil));revive();
    if(s.over||s.now>=time-1e-6)throw new FightOver();
  };
  const ready=slot=>(s.cooldownUntil[slot]??0)<=s.now+1e-6;
  const afford=slot=>{const ok=s.mana>=s.manaCost(slot);if(!ok)oom++;return ok};
  let comboEnd=0;
  try{
    for(const slot of COMBOS[plan]??[])cast(slot);
    comboEnd=s.now;
    if(loop)while(!s.over&&s.now<time-1e-6&&id<200){
      if(shield&&ready('W')&&afford('W')){cast('W');continue}
      if(ready('Q')&&afford('Q')){cast('Q');continue}
      if(ready('E')&&afford('E')){cast('E');continue}
      if(s.nextAttackAt<=s.now+1e-6){cast('AA');continue}
      const next=Math.min(s.nextAttackAt,...['Q','E'].map(x=>s.cooldownUntil[x]??0).filter(t=>t>s.now+1e-6));
      s.runUntil(Math.min(time,next));revive();
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  assert(id<200);
  // Without the loop: let the last missiles and short burns land.
  s.runUntil(loop?time:Math.min(time,s.now+3));s.finish();
  const warnings=[...s.warnings,...s.build.warnings].filter(w=>!/action skipped/.test(w));
  assert(!warnings.length,JSON.stringify([ids,warnings]));
  const shots=s.damages.filter(x=>x.target===0),sum=xs=>xs.reduce((a,x)=>a+x,0),round=Math.round;
  const upTo=t=>sum(shots.filter(x=>x.t<=t+1e-6).map(x=>x.final));
  const kill=shots.find(x=>x.hpAfter<=0)?.t??null;
  const r={ap:round(s.stat('ap')),hp:round(st.hp),mana:round(s.stat('mana')),ehp:round(st.hp/(.6/(1+st.armor/100)+.4/(1+st.mr/100))),
    damage:round(sum(shots.map(x=>x.final))),kill:kill===null?null:+kill.toFixed(2),comboEnd:+comboEnd.toFixed(2),
    kills,aa:shots.filter(x=>x.label==='AA').length,q:casts.filter(x=>x[1]==='Q').length,
    spent:round(s.manaSpent),oom,low:round(s.minHp),dead:s.diedAt,heal:round(sum(s.heals.filter(h=>h.kind!=='regen'&&!h.ally).map(h=>h.effective))),shield:round(s.absorbed)};
  if(loop&&!COMBOS[plan])r.dps=round(sum([5,6,7,8,9,10].filter(t=>t<=time).map(t=>upTo(t)/t))/[5,6,7,8,9,10].filter(t=>t<=time).length);
  if(trace)Object.assign(r,{casts,trace:s.damages.map(x=>[+x.t.toFixed(2),x.label,round(x.final)])});
  return r;
}
/** Everything measured for one build at one stage. */
export function measure({ids,stage,runes,limit,wide}){
  const o={runes},st=stages[stage];
  const rate=(target,more)=>fight(ids,stage,'sustained',{...o,target,respawn:true,...more});
  const soft=rate('soft'),tough=rate('tough'),combo=fight(ids,stage,'combo',{...o,target:'tough'});
  const row={ids,stage,ap:soft.ap,hp:soft.hp,mana:soft.mana,ehp:soft.ehp,
    poke:fight(ids,stage,'poke',o).damage,trade:fight(ids,stage,'trade',o).damage,
    combo:combo.damage,comboTime:combo.comboEnd,
    // All-in until the kill, and the Q + E + AA pattern alone.
    killSoft:fight(ids,stage,'combo',{...o,loop:true,time:12}).kill,killTough:fight(ids,stage,'combo',{...o,target:'tough',loop:true,time:15}).kill,
    dpsSoft:soft.dps,dpsTough:tough.dps,ttkTough:fight(ids,stage,'sustained',{...o,target:'tough',time:15}).kill,
    spent:tough.spent,oom:fight(ids,stage,'sustained',{...o,target:'tough',respawn:true,time:40}).oom};
  if(st.tank){row.dpsTank=rate('tank').dps;row.ttkTank=fight(ids,stage,'sustained',{...o,target:'tank',time:20}).kill}
  if(wide){
    row.pair=rate('tough',{n:2}).dps;
    row.heal=rate('tough',{dps:600}).heal;row.healGw=rate('tough',{dps:600,gw:true}).heal;
  }
  if(limit){
    // The highest incoming DPS survived through 8 s of the sustained pattern with W on cooldown.
    let lo=0,hi=4000;
    while(hi-lo>8){
      const m=(lo+hi)/2,r=rate('tough',{time:8,dps:m,shield:true});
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
    for(const [plan,o] of [['poke',{}],['trade',{}],['combo',{target:'tough'}],['sustained',{target:'tough',respawn:true}]])console.log(plan,JSON.stringify(fight([6655,4645,SORCS],'two',plan,{trace:true,...o})));
    process.exit();
  }
  if(mode==='path'){
    for(const [x] of choose(1))jobs.push({ids:[x,SORCS],stage:'one',limit:true,group:'first'});
    for(const pair of choose(2))if(legal(pair))jobs.push({ids:[...pair,SORCS],stage:'two',limit:true,group:'second'});
    for(const three of choose(3))if(legal(three))jobs.push({ids:[...three,SPELLSLINGER],stage:'three',limit:true,group:'third'});
  }else if(mode==='screen'){
    for(const five of choose(5))if(legal(five))jobs.push({ids:[...five,SPELLSLINGER],stage:'full'});
  }else if(mode==='final'){
    const {rows}=JSON.parse(readFileSync(dir+'screen.json')),sets=new Map();
    const add=ids=>sets.set([...ids].sort().join(),ids);
    const max=k=>Math.max(...rows.map(r=>r[k]));
    const m={combo:max('combo'),dpsSoft:max('dpsSoft'),dpsTough:max('dpsTough'),poke:max('poke'),ehp:max('ehp')};
    const scores=[r=>r.combo,r=>r.dpsTough,r=>r.dpsSoft,r=>r.dpsTank,r=>r.poke,r=>r.killTough===null?-99:-r.killTough,
      r=>r.combo/m.combo+r.dpsTough/m.dpsTough+r.poke/m.poke,
      r=>(r.combo/m.combo+r.dpsTough/m.dpsTough)*(r.ehp/m.ehp)**.5,
      r=>(r.combo/m.combo+r.dpsTough/m.dpsTough)*(r.ehp/m.ehp)];
    for(const score of scores)[...rows].sort((a,b)=>score(b)-score(a)).slice(0,15).forEach(r=>add(r.ids));
    // Every item's best three builds by the balanced score, so each one is represented.
    for(const x of pool)[...rows].filter(r=>r.ids.includes(x)).sort((a,b)=>scores[6](b)-scores[6](a)).slice(0,3).forEach(r=>add(r.ids));
    for(const ids of sets.values())jobs.push({ids,stage:'full',limit:true,wide:true});
  }else if(mode==='extras'){
    const builds=JSON.parse(process.argv[3]??'null')??{three:[6655,4645,3089],full:[6655,4645,3089,3135,3157]};
    const swap=(i,x)=>PAGE.map((r,k)=>k===i?x:r);
    const pages={base:PAGE,'Arcane Comet':swap(0,8229),'Summon Aery':swap(0,8214),
      'Manaflow Band':swap(1,8226),'Transcendence':swap(2,8210),'Absolute Focus':swap(2,8233),Scorch:swap(3,8237),
      'Presence of Mind':swap(4,8009),'Coup de Grace':swap(5,8014),'Adaptive instead of attack speed':swap(6,5008),'Adaptive instead of move speed':swap(7,5008),
      'Electrocute (Domination primary)':[8112,8126,8138,8106,8224,8236,5005,5010,5011],
      'Dark Harvest (Domination primary)':[8128,8126,8138,8106,8224,8236,5005,5010,5011],
      'First Strike (Inspiration primary)':[8369,8304,8345,8347,8224,8236,5005,5010,5011]};
    for(const [stage,items] of Object.entries(builds)){
      for(const [page,runes] of Object.entries(pages))jobs.push({ids:[...items,SPELLSLINGER],stage,runes,limit:true,wide:true,group:'runes',page});
      for(const boot of [SPELLSLINGER,3171,3170,3173,3174])jobs.push({ids:[...items,boot],stage,limit:true,wide:true,group:'boots',boot});
    }
    for(const boot of [3020,3158,3009,3111])jobs.push({ids:[builds.three[0],boot],stage:'one',limit:true,group:'boots',boot});
  }else throw Error('mode');
  console.log(jobs.length,'builds');
  const rows=await parallel(jobs);
  writeFileSync(dir+mode+'.json',JSON.stringify({stages,page:PAGE,names:Object.fromEntries([...pool,3040,3020,3158,3009,3111,3175,3171,3170,3173,3174].map(i=>[i,name(i)])),rows}));
}
}
