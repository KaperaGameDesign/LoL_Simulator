// Run from engine with node --experimental-strip-types --no-warnings tools/aatrox-long.mjs
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {writeFileSync,readFileSync} from 'node:fs';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {installProcs} from '../src/combat/procs.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {choose,pressure,data,cards,champion} from './aatrox.mjs';
const dir='../reports/aatrox/', boots=[3047,3008,3158,3111], hydras=[3748,6631,3074,6698];
const main=[3078,2501,3748,3053,6694],blade=[3078,2501,3748,6694,6699];
const runes=[8010,9111,9104,8014,8429,8242], tank={hp:6500,armor:260,mr:155,champion:true};
const round=Math.round, sum=(xs,key)=>xs.reduce((a,x)=>a+x[key],0);
function fight({items,style='weave',target=tank,dps=1400,time=20,level=20,mods=[5005,5001,5001],gw=false,trace=false,tag,refill=.2,mix,legend=10}){
  const lane=level===9;
  const s=new Sim(data,cards,{champion,level,quest:lane?undefined:'top',minute:lane?11:35,
    ranks:lane?{Q:5,E:2,W:1,R:1}:{Q:5,E:5,W:5,R:3},items,runes:[...runes,...mods],
    state:{'rune:9104':{legend},'item:3008':{takedowns:10}}},
    KITS.Aatrox,[target],{assumeNearby:false,crit:'expected',movement:'approach',distance:500,grievous:gw});
  installProcs(s);
  // Restore dummy HP at low health. Never grant a kill, refresh R, or change the max HP used by P.
  const deal=s.damage.bind(s);
  s.damage=(...args)=>{
    const ev=deal(...args);
    if(refill===null)return ev;
    if(ev.hpAfter<=0)throw Error('dummy killed '+items);
    if(s.target.damageTaken>=target.hp*(1-refill))s.target.damageTaken=0;
    return ev;
  };
  const debt=pressure(s,time,dps,mix);
  const h=items.find(id=>hydras.includes(id)),src='item:'+h;
  const windows=lane?[3,6,10,15,20]:[10,15,20],points=[];
  for(const t of windows.filter(x=>x<=time))s.at(t,()=>points.push({t,debt:round(debt()),low:round(s.minHp),shield:round(s.absorbed)}),'expiry');
  s.deadline=time;
  s.fire({point:'start',tags:[],effectiveness:1,instance:0});
  s.kit.start(s);
  let id=0,aa=0,last='',stage=0;
  function cast(slot,overlap=false){
    s.currentAction=slot;
    s.activation=id++;
    s.concurrent=overlap;
    try{
      if(slot==='active')s.useActive(src);
      else s.kit.actions[slot](s,{do:slot,sweet:true,pull:true});
    }finally{s.concurrent=false}
    if(!overlap)last=slot;
  }
  const cd=k=>s.cooldownUntil[k]??0;
  const free=()=>s.runUntil(Math.min(time,Math.max(s.now,s.busyUntil)));
  try{
    cast('R');
    while(!s.over&&id<180){
      free();if(s.over||s.now>=time-1e-8)break;
      const t=s.now,ready=k=>cd(k)<=t+1e-8;
      if(h&&last==='AA'&&s.hooks.activeReadyAt(s,src,0)<=t+1e-8&&ready(src)){
        cast('active');
        if(h===3748)cast('AA');
        continue;
      }
      if(stage&&ready('W')){cast('W');continue}
      const inSeries=stage===1||stage===2;
      const want=style==='double'?2:style==='fast'?0:1;
      if(inSeries&&style!=='poke'&&aa<want){cast('AA');aa++;continue}
      if(ready('Q')){
        stage=s.nextStage.Q??1;
        cast('Q');aa=0;
        if(ready('E'))cast('E',true);
        continue;
      }
      // Never hold a new Q series for an attack that has not started yet.
      const spell=Math.min(cd('Q'),cd('W'));
      if(inSeries||(style==='poke'&&aa>=1)||s.nextAttackAt>=spell-1e-8){
        s.runUntil(Math.min(spell,time));continue;
      }
      cast('AA');aa++;
    }
  }catch(e){if(!(e instanceof FightOver))throw e}
  if(id>=180)throw Error('rotation stalled');
  s.runUntil(time);s.finish();
  if(s.warnings.length||s.build.warnings.length)throw Error(JSON.stringify([items,s.warnings,s.build.warnings]));
  const stats=s.statSamples[0].stats;
  for(const p of points){
    const hits=s.damages.filter(d=>d.t<=p.t&&d.target===0),casts=s.spans.filter(x=>x.start<p.t);
    const heal=s.heals.filter(x=>x.t<=p.t&&x.kind!=='regen');
    Object.assign(p,{damage:round(sum(hits,'final')),heal:round(sum(heal,'effective')),drain:round(sum(heal.filter(x=>x.label==='Umbral Dash'),'effective')),
      aa:hits.filter(d=>d.label==='AA').length,p:hits.filter(d=>d.slot==='P').length,q:hits.filter(d=>d.slot==='Q').length,
      w:hits.filter(d=>d.label==='W chain pull').length,e:casts.filter(x=>x.row==='E').length,active:casts.filter(x=>x.row===src).length,
      sheen:round(sum(hits.filter(d=>d.key==='item:3078'),'final'))});
    if(!Number.isFinite(p.damage+p.heal+p.low))throw Error('bad score');
  }
  const result={items,tag,style,hp:round(stats.hp),ehp:round(stats.hp/(.75/(1+stats.armor/100)+.25/(1+stats.mr/100))),dead:s.diedAt,points};
  if(refill===null){
    const kill=s.damages.find(d=>d.hpAfter<=0)?.t;
    Object.assign(result,{kill,damage:Math.min(target.hp,round(sum(s.damages,'final'))),shield:round(s.absorbed),healing:round(sum(s.heals.filter(h=>h.kind!=='regen'&&h.key!=='rune:9111'&&(!kill||h.t<kill)),'effective'))});
  }
  if(trace)Object.assign(result,{casts:s.spans.map(x=>[x.start,x.name]),hits:s.damages.map(d=>[d.t,d.label,round(d.final)])});
  return result;
}
function evaluate(job){
  if(!job.limit)return fight(job);
  let lo=0,hi=8000,best;
  for(let i=0;i<12;i++){
    const dps=(lo+hi)/2,r=fight({...job,dps});
    if(r.dead!==null||r.points.at(-1)?.low<1)hi=dps;
    else{best=r;lo=dps}
  }
  return {...best,limit:round(lo)};
}
if(!isMainThread)parentPort.on('message',jobs=>parentPort.postMessage(jobs.map(evaluate)));
async function batch(name,jobs){
  let next=0;const out=[],start=Date.now();
  console.log(name,jobs.length);
  await Promise.all(Array.from({length:Math.min(12,jobs.length)},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function send(){
      if(next>=jobs.length){w.terminate();resolve();return}
      const i=next;next+=12;
      w.once('message',rows=>{rows.forEach((v,j)=>out[i+j]=v);send()});
      w.postMessage(jobs.slice(i,i+12));
    }
    w.on('error',reject);send();
  })));
  writeFileSync(dir+name+'.json',JSON.stringify(out));
  console.log(name,(Date.now()-start)/1000);
}
if(isMainThread){
  const mode=process.argv[2];
  if(mode==='tri'){
    const jobs=[];
    for(const [name,base] of Object.entries({hp:[2501,3748,3053,6694],ad:[6698,6699,6694,3161]})){
      for(const id of [3078,6692,3161,3071,2517,3181,3073,6610,3053,2501,6699]){
        if(base.includes(id))continue;
        const fixed=id===3071?base.map(x=>x===6694?2517:x):base;
        for(const style of ['weave','double','fast','poke'])for(const dps of [0,1400]){
          const items=[...fixed,id,3047];
          jobs.push({tag:name+'/'+id+'/'+dps,items,style,dps});
        }
      }
    }
    for(const [mods,id] of [[[5005,5008,5001],'asAd'],[[5008,5008,5001],'ad']]){
      for(const [tag,items] of Object.entries({profane:[3078,3161,6694,6699,6698,3158],short:[3078,6698,6694,6699,6692,3158],steel:[3078,2517,6694,6699,6698,3047]})){
        for(const time of [10,15,20])jobs.push({items,tag:tag+'/'+id+'/'+time,mods,time,limit:true});
      }
    }
    await batch('tri',jobs);
  }
  if(mode==='final'){
    const sets={
      old:main,burst:blade,cleaver:[3078,2501,3748,3053,3071],
      balanced:[3078,2501,3748,2517,3071],shojin:[3078,2501,3748,3161,6694],
      profane:[3078,3161,6694,6699,6698],ravenous:[3078,3074,6694,6699,6692],
      haste:[2517,3161,6694,6699,6692],steel:[3078,2517,6694,6699,6698],
      short:[3078,6698,6694,6699,6692],eclipse:[3078,3161,6694,6699,6692],
      hp:[3078,2501,3161,6694,6699],hull:[3078,2517,6694,6699,3181],
      plate:[3078,3073,6694,6699,6692],sky:[3078,2501,3748,6610,6694],
      tanky:[3078,2501,3748,6665,3071],dd:[3078,6333,2501,3748,3071],
      noTri:[2501,3748,3053,3071,2517],noTri2:[2517,3161,6694,6699,6698],
    };
    const jobs=[];
    for(const [tag,ids] of Object.entries(sets))for(const b of boots){
      const base={items:[...ids,b],tag};
      for(const style of ['weave','double','fast','poke']){
        jobs.push({...base,style,trace:true});
        for(const [shard,mods] of Object.entries({haste:[5007,5001,5001],ad:[5008,5008,5001],asAd:[5005,5008,5001]}))
          jobs.push({...base,style,mods,tag:tag+'/'+shard});
      }
      for(const time of [10,15,20])jobs.push({...base,time,limit:true,tag:tag+'/limit'+time});
      jobs.push({...base,gw:true,limit:true,tag:tag+'/gw'});
      jobs.push({...base,target:{hp:4653,armor:220,mr:129,champion:true},tag:tag+'/bruiser'});
      jobs.push({...base,refill:.5,tag:tag+'/high'});
    }
    await batch('long-final',jobs);
  }
  if(mode==='demo')console.log(fight({items:[...main,3047],trace:true}));
  if(mode==='full')await batch('long',Array.from(choose(0,[]),items=>({items})));
  if(mode==='swap'){
    const all=JSON.parse(readFileSync(dir+'long.json'));
    const seeds=new Map(),sets=new Map();
    const add=(m,ids)=>m.set([...ids].sort().join(','),ids);
    for(const ids of [main,blade,[3078,2501,3748,3053,3071]])add(seeds,ids);
    for(let i=0;i<3;i++){
      const ranked=all.filter(x=>x.points[i]).sort((a,b)=>b.points[i].damage-a.points[i].damage);
      for(const check of [x=>true,x=>!x.items.includes(3078),x=>x.ehp>=12500,x=>x.ehp>=14500]){
        let count=new Set();
        for(const x of ranked)if(check(x)){
          add(seeds,x.items.slice(0,5));count.add(x.items.slice(0,5).join(','));
          if(count.size===2)break;
        }
      }
    }
    for(const ids of seeds.values()){
      add(sets,ids);
      for(const id of [3181,3073,6698])for(let i=0;i<5;i++){
        const trial=ids.with(i,id);
        if(trial.filter(k=>hydras.includes(k)).length===1||!trial.some(k=>hydras.includes(k)))add(sets,trial);
      }
    }
    const jobs=[];
    for(const ids of sets.values())for(const b of boots)jobs.push({items:[...ids,b]});
    console.log('families',seeds.size,sets.size);
    await batch('swap',jobs);
  }
  if(mode==='lane'){
    const jobs=[];
    for(const id of [3078,6692,3161,3071,3748,3074,6631,6694,6699,6610,2517,3181,3073,6698])
      for(const style of ['weave','double','fast','poke'])for(const legend of [10,4])
        for(const refill of [null,.2])jobs.push({items:[id],level:9,target:{hp:2000,armor:72,mr:46,champion:true},
          time:10,dps:350,style,legend,refill,tag:legend+'-'+(refill?'dummy':'kill'),trace:true});
    await batch('lane',jobs);
    const budgets=[
      [2900,[[6692],[3057,3051,1028,1036],[1037,2021,1028],[3044,3067,1037]]],
      [3100,[[6692],[3057,3051,1028,1036],[3161],[3071]]],
      [3350,[[6692,1036],[3078],[3161],[3071,1036]]]
    ];
    const buy=[];
    for(const [gold,choices] of budgets)for(const items of choices)for(const style of ['weave','poke','fast']){
      const price=items.reduce((v,id)=>v+data.items[id].price.total,0);
      if(price>gold)throw Error('budget exceeded');
      buy.push({tag:String(gold),items,style,legend:4,level:9,time:10,dps:350,refill:null,target:{hp:2000,armor:72,mr:46,champion:true}});
    }
    await batch('budget',buy);
  }
}
