import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {trial,scenarios} from './aatrox-path.mjs';
const dir='../reports/aatrox/';
function measure({ids,gw,name}){
  const xs=[];
  for(let j=0;j<5;j++){
    const sim=scale=>trial({ids,stage:5,stress:gw?'gw':undefined,scale},name,j);
    const base=sim(1),pass=x=>!x.death&&x.low>=1&&x.remaining-x.debt>=1;
    let lo=pass(base)?1:0,hi=lo?4:1;
    while(hi>=4&&pass(sim(hi))){lo=hi;hi*=2;assert(hi<=16)}
    for(let i=0;i<8;i++){
      const mid=(lo+hi)/2;
      if(pass(sim(mid)))lo=mid;else hi=mid;
    }
    xs.push({dps:base.total/base.time,primary:base.dmg/base.time,limit:lo*scenarios[name][3],
      scale:lo,alive:+pass(base),heal:base.heal,ehp:base.ehp,shield:base.shield});
  }
  return Object.fromEntries(Object.keys(xs[0]).map(k=>[k,+((xs.reduce((a,x)=>a+x[k],0))/5).toFixed(4)]));
}
if(!isMainThread)parentPort.on('message',job=>parentPort.postMessage(measure(job)));
else{
  const {rows,names}=JSON.parse(readFileSync(dir+'path.json'));
  const sets=new Map();
  function add(ids){
    assert(ids.length===5&&new Set(ids).size===5);
    assert(![[3053,3156],[3071,6694]].some(g=>g.every(id=>ids.includes(id))));
    sets.set([...ids].sort().join(),ids);
  }
  for(const r of rows)if(r.tag==='fifth'&&!r.stress)add(r.ids);
  for(const pen of [3071,6694]){
    for(const flex of [3053,2501,6692,6610,6699,2517])add([pen,3161,6333,3065,flex]);
    for(const flex of [3053,2501,6610])add([pen,3161,2502,3065,flex]);
    for(const flex of [3053,6699,6610])add([pen,2501,6333,3065,flex]);
    add([pen,3161,6699,6692,2517]);
    add([pen,3161,2501,3053,3065]);
    add([pen,3161,2501,6333,3156]);
    add([pen,3161,2501,6333,4401]);
  }
  const jobs=[];
  for(const ids of sets.values())for(const gw of [false,true])for(const name in scenarios)jobs.push({ids,gw,name});
  const result=[];let next=0;
  console.log(sets.size,jobs.length);
  await Promise.all(Array.from({length:12},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function send(){
      if(next===jobs.length){w.terminate();resolve();return}
      const i=next++;
      w.once('message',r=>{result[i]={...jobs[i],...r};if(i%200===0)console.log(i);send()});
      w.postMessage(jobs[i]);
    }
    w.on('error',reject);send();
  })));
  writeFileSync(dir+'joint.json',JSON.stringify({names,scenarios,result}));
}
