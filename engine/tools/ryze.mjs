// From engine: node --experimental-strip-types --no-warnings tools/ryze.mjs screen|final
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {loadChampion} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {data,cards} from './aatrox.mjs';
const champion=loadChampion('Ryze'),dir='../reports/ryze/';
const boots=[3175,3171,3174,3173],core=[3040,3089];
const pool=[6657,4633,3150,8010,3137,3135,2503,3100,3110,3157,3102,4629,4645,4646,6653,6655,2510,3121,3042,3065,4628,3118];
const legal=ids=>new Set(ids).size===ids.length&&[[8010,3137,3135],[3100,2510]].every(group=>group.filter(x=>ids.includes(x)).length<=1);
const profiles={
  burst:[3000,110,60,2,900,1],bruiser:[5200,210,120,6,1500,1],
  tank:[8200,300,220,10,1200,1],pair:[5500,200,140,7,1850,2],
  screen:[16000,200,155,8,1050,1],combo:[6000,110,60,2,900,1],
  short:[16000,200,155,6.5,1050,1],long:[16000,200,155,9.5,1050,1],
  ...Object.fromEntries([60,100,150,220,300].map(m=>['mr'+m,[5200,190,m,6,950,1]]))
};
export function fight(ids,profile,style='weave',gw=false,scale=1,trace=false,setup={}){
  const [hp,armor,mr,time,dps,n]=profiles[profile]??profile;
  const {level=18,minute=32,stacks=10,charged=0,magic=.4}=setup;
  const effective=Math.min(18,level+Number(stacks===10&&ids.includes(6657)));
  const R=effective>=16?3:2;
  const s=new Sim(data,cards,{champion,level,minute,quest:'mid',ranks:{Q:5,E:5,W:effective-10-R,R},items:ids,
    runes:[8230,8226,8210,8237,8345,8347,5008,5008,5011],
    state:{'item:6657':{stacks},'item:3003':{charged},'rune:8226':{mana:250},'rune:8345':{biscuits:3},'item:3121':{crowd:n>1}}},
    KITS.Ryze,Array.from({length:n},()=>({hp,armor,mr,champion:true})),
    {assumeNearby:false,crit:'expected',movement:'stand',distance:500,grievous:gw});
  installProcs(s);
  assert.equal(s.sheet.level,effective);
  s.deadline=time;s.fire({point:'start',tags:[],effectiveness:1,instance:0});s.kit.start?.(s);
  const st=s.statSamples[0].stats,ap=s.stat('ap'),mana=s.stat('mana'),raw=dps*scale;
  for(let i=1;i<=time*4;i++)s.at(i/4,()=>{
    s.takeDamage('physical',raw*(1-magic)*5/12/4);
    if(!s.over)s.takeDamage('magic',raw*magic/4);
  });
  const interval=1/(1+s.stat('enemyAttackSpeed'));
  for(let t=interval/2;t<=time;t+=interval)s.at(t,()=>s.takeDamage('physical',raw*(1-magic)*7/12,true));
  const {opening=style==='root'?'QEWQ':'QEQWQ',protectFlux=false,preferE=0}=setup;
  let id=0,safeW=0;
  const casts=[];
  const cast=slot=>{
    if(trace)casts.push([s.now,slot]);
    s.currentAction=slot;s.activation=id++;
    if(slot==='AA')s.basicAttack();else s.kit.actions[slot](s,{do:slot,targets:n});
    if(slot==='E')safeW=s.busyUntil+.33;
    s.runUntil(Math.min(time,s.busyUntil));
    if(s.over||s.now>=time-1e-6)throw new FightOver();
  };
  try{
    for(const slot of opening){
      if(slot==='W'&&opening==='QEQWQ')s.runUntil(s.now+(setup.wDelay??.08));
      cast(slot);
    }
    while(!s.over&&s.now<time-1e-6&&id<100){
      const e=s.cooldownUntil.E,readyW=Math.max(s.cooldownUntil.W,protectFlux?safeW:0);
      const w=preferE>0&&e<=Math.max(s.now,readyW)+preferE?Infinity:readyW,soon=Math.min(e,w);
      if(soon<=s.now+1e-6){cast(e<=w?'E':'W');cast('Q');continue}
      if(style==='paced'&&soon-s.now>.55&&s.nextAttackAt<=s.now){
        s.runUntil(Math.min(time,s.now+.18));
        if(s.over||s.now>=time)break;
        cast('AA');continue;
      }
      if(style==='weave'&&Math.max(s.nextAttackAt,s.now)+.25<=Math.min(time,soon)){cast('AA');continue}
      s.runUntil(Math.min(time,soon));
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  assert(id<100);s.runUntil(time);s.finish();
  assert(!s.build.warnings.length&&!s.warnings.length,JSON.stringify([ids,s.warnings,s.build.warnings]));
  const sum=xs=>xs.reduce((a,x)=>a+x,0),round=Math.round;
  const shots=s.damages.filter(x=>x.target===0),kill=shots.find(x=>x.hpAfter<=0)?.t;
  const restored=s.heals.filter(h=>h.kind!=='regen'&&!h.ally);
  const r={ap:round(ap),mana:round(mana),hp:round(st.hp),ehp:round(st.hp/(.6/(1+st.armor/100)+.4/(1+st.mr/100))),
    damage:round(Math.min(hp,s.target.damageTaken)),total:round(sum(s.targets.map(t=>Math.min(hp,t.damageTaken)))),
    aa:shots.filter(x=>x.label==='AA').length,q:shots.filter(x=>x.slot==='Q').length,flux:shots.filter(x=>x.label==='Overload · Flux').length,
    spellblade:round(sum(shots.filter(x=>x.key==='item:3100'||x.key==='item:2510').map(x=>x.final))),
    heal:round(sum(restored.map(x=>x.effective))),shield:round(s.absorbed),low:round(s.minHp),dead:s.diedAt,kill:kill??null,
    spent:round(s.manaSpent)};
  if(trace)Object.assign(r,{trace:s.damages.map(x=>[x.t,x.label,round(x.final)]),casts,ah:s.haste('E'),ms:st.moveSpeed,endMS:s.stat('moveSpeed')});
  assert(Number.isFinite(r.damage+r.ehp+r.mana+r.low+r.ap));
  return r;
}
function run({ids,profile,style,gw,limit}){
  const base=fight(ids,profile,style,gw);
  if(limit){
    let lo=0,hi=4;
    for(let i=0;i<9;i++){
      const m=(lo+hi)/2,r=fight(ids,profile,style,gw,m);
      if(r.dead!==null||r.low<1)hi=m;else lo=m;
    }
    assert(lo<3.99);base.limit=Math.round(lo*profiles[profile][4]);
  }
  return base;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
if(!isMainThread)parentPort.on('message',batch=>parentPort.postMessage(batch.map(run)));
else{
  mkdirSync(dir,{recursive:true});
  const mode=process.argv[2],sets=new Map(),jobs=[];
  function add(ids){
    if(ids.length===6&&legal(ids))sets.set([...ids].sort().join(),ids);
  }
  if(mode==='demo'){
    for(const style of ['weave','root'])console.log(fight([...core,6657,3135,3100,3175],'screen',style,false,1,true));
    process.exit();
  }
  if(mode==='gw'){
    const cache=JSON.parse(readFileSync(dir+'final.json'));
    for(const r of cache.rows)if(r.profile==='screen'&&r.gw)add(r.ids);
    for(const ids of sets.values())for(const profile of ['short','long'])jobs.push({ids,profile,style:'weave',gw:true});
  }else if(mode==='screen'){
    for(const b of boots)for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++)for(let k=j+1;k<pool.length;k++)
      add([...core,pool[i],pool[j],pool[k],b]);
    for(const b of boots)for(const pen of [3135,3137,8010])for(const x of pool)for(const kept of [3040,3089,3121])
      add([kept,6657,pen,4633,x,b]);
    for(const ids of sets.values())jobs.push({ids,profile:'screen',style:'weave'});
  }else if(mode==='final'){
    const {rows}=JSON.parse(readFileSync(dir+'screen.json'));
    for(const b of boots){
      for(const single of [true,false]){
      const rs=rows.filter(r=>r.ids.includes(b)&&(!single||r.ids.filter(x=>[3040,3042,3121].includes(x)).length<=1));
      for(const score of [r=>r.damage,r=>r.damage*(r.ehp+2*(r.heal+r.shield)),r=>r.damage*(r.ehp+2*(r.heal+r.shield))**2])
        rs.sort((a,b)=>score(b)-score(a)).slice(0,4).forEach(x=>add(x.ids));
      }
    }
    for(const x of pool)add([...core,6657,3135,x,3175]);
    for(const x of [3135,3137,8010])for(const y of [3150,4633,3100,6655,3110,3121])add([...core,6657,x,y,3175]);
    for(const b of boots)for(const x of [3150,4633,3110,6655,3100,2503,3121,3157])add([...core,6657,3135,x,b]);
    for(const x of [...core,6657,3150,3135])for(const y of [4633,6655,3110,3121])
      add([...core,6657,3150,3135].filter(i=>i!==x).concat(y,3175));
    for(const x of [3135,3137,8010])for(const y of [2503,6655,4633,3100])add([...core,3150,x,y,3175]);
    for(const x of [3135,3137,8010])add([...core,6657,2503,x,3175]);
    for(const x of [3040,3089])for(const pen of [3135,3137,8010])for(const y of [4633,2503,6655,3110,4645,3100])
      add([x,6657,3150,pen,y,3175]);
    for(const b of boots)for(const x of [3135,3137,8010])for(const y of [4633,3150,3110,2503,3100,4645,6655])add([...core,6657,x,y,b]);
    for(const x of [3135,3137,8010])for(const y of [4633,3150,3110,2503,3100,4645,6655])add([...core,x,3121,y,3175]);
    for(const x of [3135,3137,8010])for(const y of [4633,3150,3110,2503,3100,4645,6655])add([...core,x,3042,y,3175]);
    for(const ids of sets.values()){
      for(const profile of ['burst','bruiser','tank','pair'])for(const style of ['spells','weave'])jobs.push({ids,profile,style});
      for(const gw of [true,false])jobs.push({ids,profile:'screen',style:'weave',gw,limit:true});
      jobs.push({ids,profile:'screen',style:'spells'},{ids,profile:'screen',style:'root'},{ids,profile:'combo',style:'spells'});
      if(ids.includes(3100)||ids.includes(2510))jobs.push({ids,profile:'screen',style:'paced'});
      for(const profile of ['short','long','mr60','mr100','mr150','mr220','mr300'])jobs.push({ids,profile,style:'weave'});
    }
  }else throw Error('mode');
  console.log(sets.size,jobs.length);
  let next=0;const rows=[];
  await Promise.all(Array.from({length:12},()=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url));
    function send(){
      if(next>=jobs.length){worker.terminate();resolve();return}
      const i=next;next+=6;
      worker.once('message',xs=>{xs.forEach((v,j)=>rows[i+j]={...jobs[i+j],...v});send()});
      worker.postMessage(jobs.slice(i,i+6));
    }
    worker.on('error',reject);send();
  })));
  writeFileSync(dir+mode+'.json',JSON.stringify({profiles,names:Object.fromEntries([...pool,...core,...boots].map(i=>[i,data.items[i].name])),rows}));
}
}
