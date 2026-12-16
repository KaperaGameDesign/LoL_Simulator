// Run from engine: node --experimental-strip-types --no-warnings tools/aatrox.mjs screen
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,runTimeline} from '../src/combat/sim.ts';
import {installProcs} from '../src/combat/procs.ts';
import {KITS} from '../src/combat/kits/index.ts';
export const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Aatrox');
const pool=[3078,6333,2501,3074,6631,3748,6665,3053,2517,3156,3161,6610,3071,6694,3742,6699,6692,3065];
const boots=[3008,3158,3111,3047], hydras=[3074,6631,3748];
const shards=[5008,5008,5001], runes=[8010,9111,9104,8014,8429,8242], ranks={Q:5,W:5,E:5,R:3};
const dir='../reports/aatrox/';
const dummy={hp:4653,armor:220,mr:129,champion:true};
const tank={hp:6500,armor:260,mr:155,champion:true};
export function* choose(start,items){
  if(items.length===5){for(const b of boots)yield [...items,b];return}
  for(let i=start;i<pool.length;i++){
    const id=pool[i];
    if([hydras,[3053,3156],[3071,6694]].some(g=>g.includes(id)&&items.some(x=>g.includes(x))))continue;
    yield* choose(i+1,[...items,id]);
  }
}
function rotation(items,pattern,reset,slot='first'){
  const [a,b]=pattern.split('').map(Number);
  const h=items.find(i=>hydras.includes(i)),active={do:'active',item:h};
  const aa=n=>Array(n).fill('AA');
  const list=['R','Q',{do:'E',concurrent:true},'W',...aa(a),'Q',...aa(b),'Q',...aa(8)];
  if(h){
    let first=list.indexOf('AA');
    if(slot==='second')first=list.indexOf('AA',list.indexOf('Q',2));
    if(slot==='late')first=list.indexOf('AA',list.lastIndexOf('Q'));
    if(h===3748){
      // A bonus reset is additional to the specified number of ordinary attacks.
      list.splice(first+1,0,active,'AA');
    }else list.splice(first+1,0,active);
  }
  if(reset){list.splice(2,1);list.splice(list.indexOf('AA')+1,0,'E','AA')}
  return list.map(x=>typeof x==='string'?{do:x}:x);
}
function fight({items,pattern='11',mods=shards,target=dummy,dps=1800,time=6,stacks=10,gw=false,reset=false,detail=false,cc=false,mix=[.4,.35,.25],distance=500,charged=true,slot='first',tag,gap=0}){
  const state={'rune:9104':{legend:10},'rune:8242':{cc},'item:3008':{takedowns:stacks},'item:6699':{charged}};
  const s=new Sim(data,cards,{champion,level:20,quest:'top',minute:35,ranks,items,runes:[...runes,...mods],state},KITS.Aatrox,[target],{assumeNearby:false,crit:'expected',movement:'approach',distance,grievous:gw});
  installProcs(s);
  const {hp,armor,mr}=s.statSamples[0].stats;
  const pending=pressure(s,time,dps,mix);
  // Stop the queue at the horizon, including impacts already scheduled at that instant.
  s.at(time,()=>{if(!s.over)s.endedAt=time},'expiry');
  const steps=rotation(items,pattern,reset,slot);
  runTimeline(s,gap?steps.flatMap((step,i)=>i&&!step.concurrent?[{wait:gap},step]:[step]):steps);
  s.finish();
  const debt=pending();
  if(s.warnings.length||s.build.warnings.length)throw Error(JSON.stringify([items,s.warnings,s.build.warnings]));
  const hits=s.damages.filter(d=>d.target===0),kill=hits.find(d=>d.hpAfter<=0)?.t??null;
  const sum=(arr,key)=>arr.reduce((v,x)=>v+x[key],0);
  const damage=t=>Math.min(target.hp,sum(hits.filter(d=>d.t<=t),'final'));
  const heal=s.heals.filter(h=>!h.ally&&h.kind!=='regen'&&!['rune:9111','item:6333'].includes(h.key));
  const result={items,pattern,mods,hp,armor,mr,ehp:hp/(.75/(1+armor/100)+.25/(1+mr/100)),d3:damage(3),d4:damage(4),d5:damage(5),d6:damage(time),kill,dead:s.diedAt,low:s.minHp,healing:sum(heal,'effective'),potential:sum(heal,'final'),shield:s.absorbed,debt,aa:hits.filter(d=>d.label==='AA').length,p:hits.filter(d=>d.slot==='P').length};
  if(!Number.isFinite(result.d6+result.healing+result.ehp+debt))throw Error('invalid stats');
  if(detail)Object.assign(result,{events:hits.map(d=>[d.t,d.label,d.final]),heals:heal.map(h=>[h.t,h.label,h.final,h.effective]),actions:s.spans.map(x=>[x.start,x.name])});
  return {...result,tag,slot,drain:sum(heal.filter(h=>h.label==='Umbral Dash'),'effective')};
}
// One auto / second plus four spell pulses / second. Ignore Pain stores post-mitigation damage.
export function pressure(s,time,dps,mix=[.4,.35,.25]){
  let debt=0;
  function hurt(type,raw,aa=false){
    if(!raw||s.over)return;
    const frac=s.stat('damageDelayed');
    if(frac>0){
      const amount=raw*frac*(1-s.stat('damageReduction'))*100/(100+s.stat(type==='physical'?'armor':'mr'))*(aa?1-s.stat('attackDamageReduction'):1);
      debt+=amount;
      for(let j=1;j<=3;j++)s.at(s.now+j,()=>{debt-=amount/3;s.takeDamage('true',amount/3)});
    }
    s.takeDamage(type,raw*(1-frac),aa);
  }
  for(let i=1;i<=time*4;i++)s.at(i/4,()=>{
    if(i%4===2)hurt('physical',dps*mix[0],true);
    hurt('physical',dps*mix[1]/4);
    hurt('magic',dps*mix[2]/4);
  });
  return ()=>debt;
}
function evaluate(job){
  if(!job.limit)return fight(job);
  let lo=0,hi=8000,r;
  for(let i=0;i<12;i++){
    const dps=(lo+hi)/2,trial=fight({...job,dps});
    if(trial.dead!==null||trial.low<1)hi=dps;else{lo=dps;r=trial}
  }
  return {...r,limit:lo};
}
if(!isMainThread && workerData===true){
  parentPort.on('message',jobs=>parentPort.postMessage(jobs.map(evaluate)));
}
async function batch(name,jobs){
  const start=Date.now(),out=[],size=24;
  let next=0;
  console.log(name,jobs.length);
  await Promise.all(Array.from({length:Math.min(12,Math.ceil(jobs.length/size))},()=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:true});
    function send(){
      if(next>=jobs.length){worker.terminate();resolve();return}
      const i=next; next+=size;
      worker.once('message',rows=>{rows.forEach((v,j)=>out[i+j]=v);send()});
      worker.postMessage(jobs.slice(i,i+size));
    }
    worker.on('error',reject);send();
  })));
  writeFileSync(dir+name+'.json',JSON.stringify(out));
  console.log('seconds',(Date.now()-start)/1000);
  return out;
}
if(isMainThread && process.argv[1]?.replaceAll('\\','/').endsWith('/tools/aatrox.mjs')){
  const load=name=>JSON.parse(readFileSync(dir+name+'.json','utf8'));
  const family=r=>r.items.slice(0,5).join(',');
  const key=r=>r.items.join(',');
  const variants=[[5008,5008,5001],[5005,5008,5001],[5008,5001,5001],[5005,5001,5001],[5007,5001,5001],[5007,5008,5001]];
  const patterns=['00','01','02','10','11','12','20','21','22'];
  function shortlist(){
    const m=new Map(),normal=load('screen'),hard=load('tank').filter(r=>!r.dead);
    const pick=(list,n,score)=>{
      const sorted=list.slice().sort((x,y)=>score(y)-score(x));
      const top=new Set();
      for(const row of sorted){
        top.add(family(row));m.set(family(row),row.items.slice(0,5));
        if(top.size>=n)break;
      }
    };
    for(let floor=0;floor<=16500;floor=floor?floor+1000:9500){
      pick(normal.filter(x=>x.ehp>=floor),3,x=>x.d4);
      pick(hard.filter(x=>x.ehp>=floor),3,x=>x.d6);
    }
    pick(normal,5,x=>x.d3);
    for(const id of pool)pick(hard.filter(x=>x.items.includes(id)),1,x=>x.d6);
    for(const w of [0.2,0.5,1,2,6])pick(hard,3,x=>x.d6+w*x.low);
    return [...m.values()];
  }
  mkdirSync(dir,{recursive:true});
  const mode=process.argv[2];
  if(mode==='verify'){
    const jobs=Array.from(choose(0,[]),items=>({items,pattern:'12',mods:[5005,5001,5001]}));
    await batch('verify',jobs);
    await batch('verifyTank',jobs.map(j=>({...j,target:tank,dps:3500})));
  }
  if(mode==='final'){
    const jobs=[];
    const sets={
      burst:[3078,2501,3748,6694,6699],balanced:[3078,2501,3748,3053,6694],
      sustain:[3078,2501,3748,3053,3071],dd:[3078,6333,2501,3748,3071],
      tank:[2501,3748,6665,3053,3071],stride:[3078,2501,6631,6694,6699],
      ravenous:[3078,2501,3074,6694,6699],visage:[3078,2501,3748,3065,6694],
    };
    for(const [name,ids] of Object.entries(sets))for(const b of boots){
      const base={items:[...ids,b],mods:[5005,5001,5001],pattern:'12',target:tank,dps:3500};
      const add=(what,opts)=>jobs.push({...base,tag:name+'/'+what,...opts});
      for(const [what,opt] of Object.entries({mix:{},gw:{gw:true},ap:{mix:[.1,.1,.8]},ad:{mix:[.65,.35,0]},fresh:{stacks:0},cc:{cc:true}}))
        add(what,{...opt,limit:true});
      if(b!==3047)continue;
      for(const gap of [.05,.10,.15])for(const pattern of ['00','11','12','22'])for(const slot of ['first','second','late']){
        add('lag'+gap,{gap,pattern,slot});
      }
      for(const pattern of patterns)for(const slot of ids.includes(3748)?['first','second','late']:['first']){
        add('duel',{pattern,slot,target:dummy,dps:1800,detail:true});
        add('heavy',{pattern,slot,detail:true});
      }
      for(const mods of variants)add('shard',{mods,limit:true});
      add('uncharged',{charged:false});
      add('noDamageTaken',{dps:0});
      add('reset',{reset:true,detail:true});
      add('gw3500',{gw:true});
      for(const hp of [3500,4653,5500,6500])for(const armor of [100,160,220,280,340]){
        add('grid-'+hp+'-'+armor,{target:{hp,armor,mr:129,champion:true},dps:1800});
      }
    }
    await batch(mode,jobs);
  }
  if(mode==='demo')console.log(fight({items:[3078,3053,3071,3161,3748,3008],detail:true}));
  if(mode==='limits'){
    const jobs=[];
    for(const ids of shortlist())for(const boot of boots)for(const pattern of ['11','12','22'])
      jobs.push({items:[...ids,boot],pattern,mods:[5005,5001,5001],target:tank,limit:true});
    await batch(mode,jobs);
  }
  if(mode==='screen')await batch(mode,Array.from(choose(0,[]),items=>({items})));
  if(mode==='tank')await batch(mode,Array.from(choose(0,[]),items=>({items,target:tank,dps:3500})));
  if(mode==='search'){
    const families=shortlist();
    console.log('families',families.length);
    const jobs=[];
    for(const ids of families)for(const boot of boots)for(const pattern of patterns)for(const mods of variants)
      jobs.push({items:[...ids,boot],pattern,mods,target:tank,dps:3500});
    await batch(mode,jobs);
    await batch('duel',jobs.filter(j=>j.items.at(-1)===3008||j.items.at(-1)===3047).map(({items,pattern,mods})=>({items,pattern,mods})));
  }
}
