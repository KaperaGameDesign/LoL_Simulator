import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {trial,scenarios,purchases} from './aatrox-path.mjs';
import {data} from './aatrox.mjs';
const dir='../reports/aatrox/',boots=[3047,3111,3158,3008],hydra=[3748,3074,6631,6698];
const pool=[3071,3161,6610,6692,3078,2501,2517,6694,6699,6333,3065,3053,3156,2502,4401,...hydra];
const mean=(rows,k)=>rows.reduce((s,x)=>s+x[k],0)/rows.length;
function measure(job){
  const {ids,boot,screen,name,gw,noReset}=job,stage=ids.length;
  const out=[];
  for(const key of screen?['catch','brawl','duel','magic']: [name]){
    for(const j of screen?[{catch:2,brawl:3,duel:4,magic:0}[key]]:[0,1,2,3,4]){
      for(const wounds of screen?[false,true]:[gw]){
        const sim=scale=>trial({ids,boot,stage,scale,noReset,stress:wounds?'gw':undefined},key,j);
        const base=sim(1),pass=x=>!x.death&&x.low>=1&&x.remaining-x.debt>=1;
        const incoming=scenarios[key][3]*purchases[stage][7];
        let lo=pass(base)?1:0,hi=lo?3:1;
        if(!screen){
          while(hi>=3&&pass(sim(hi))){lo=hi;hi*=2;if(hi>24)throw Error('limit')}
          for(let i=0;i<7;i++){
            const mid=(lo+hi)/2;
            if(pass(sim(mid)))lo=mid;else hi=mid;
          }
        }
        const proxy=(base.ehp+2*(base.heal+base.shield))/(incoming*base.time);
        out.push({dps:base.total/base.time,primary:base.dmg/base.time,limit:lo*incoming,
          scale:screen?proxy:lo,alive:+pass(base),heal:base.heal,ehp:base.ehp,shield:base.shield,cd:base.cd});
      }
    }
  }
  return Object.fromEntries(Object.keys(out[0]).map(k=>[k,+mean(out,k).toFixed(4)]));
}
if(!isMainThread)parentPort.on('message',batch=>parentPort.postMessage(batch.map(measure)));
else{
  const mode=process.argv[2]??'screen',jobs=[];
  function choose(ids,start){
    if(ids.length)for(const boot of boots)jobs.push({ids,boot,screen:true});
    if(ids.length===3)return;
    for(let i=start;i<pool.length;i++){
      const x=pool[i];
      if([hydra,[3053,3156],[3071,6694]].some(g=>g.includes(x)&&ids.some(y=>g.includes(y))))continue;
      choose([...ids,x],i+1);
    }
  }
  if(mode==='screen')choose([],0);
  else for(const {ids,boot,noReset} of JSON.parse(readFileSync(dir+'buy-list.json')))for(const name in scenarios)for(const gw of [false,true])jobs.push({ids,boot,noReset,name,gw});
  const cached=mode==='extend'?JSON.parse(readFileSync(dir+'buy-final.json')).result:[];
  if(cached.length){
    if(cached.some((x,i)=>JSON.stringify(x.ids)!==JSON.stringify(jobs[i].ids)||['name','boot','gw','noReset'].some(k=>x[k]!==jobs[i][k])))throw Error('cache mismatch');
    jobs.splice(0,cached.length);
  }
  const result=[];let next=0;
  const step=mode==='screen'?8:1;
  console.log(mode,jobs.length);
  await Promise.all(Array.from({length:12},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function send(){
      if(next>=jobs.length){w.terminate();resolve();return}
      const i=next;next+=step;
      w.once('message',rs=>{rs.forEach((r,j)=>result[i+j]={...jobs[i+j],...r});if(i%(step*100)===0)console.log(i);send()});
      w.postMessage(jobs.slice(i,i+step));
    }
    w.on('error',reject);send();
  })));
  writeFileSync(dir+'buy-'+(mode==='extend'?'final':mode)+'.json',JSON.stringify({names:Object.fromEntries([...pool,...boots].map(id=>[id,data.items[id].name])),prices:Object.fromEntries([...pool,...boots].map(id=>[id,data.items[id].price.total])),result:cached.concat(result)}));
}
