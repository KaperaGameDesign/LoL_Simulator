// From engine: node --experimental-strip-types --no-warnings tools/aatrox-runes.mjs
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {trial,scenarios} from './aatrox-path.mjs';
const resolve=[8429,8242],sorcery=[8230,8275,8210,8236];
const pages={
  conq:[8010,9111,9104,8017,...resolve],
  control:[9111,9104,8017,...resolve], // Deliberately empty keystone for attribution.
  haste:[8010,9111,9105,8017,...resolve],
  last:[8010,9111,9104,8299,...resolve],
  storm:[...sorcery,...resolve],
  triumph:[...sorcery,9111,9104],
};
const builds={bc:[3071],shojin:[3161],bcSterak:[3071,3053],bcShojin:[3071,3161],
  bcVisage:[3071,3065],bcDD:[3071,6333],core:[3071,3161,3053],ad:[3071,3053,6333],
  ap:[3071,3053,3065],late:[3071,3161,3053,3065,2501]};
function run({build,gw,variant}){
  const ids=builds[build],stage=ids.length,page=pages[variant],result={};
  for(const name in scenarios){
    const xs=Array.from({length:5},(_,j)=>trial({ids,stage,page,boot:stage===5?undefined:3047,stress:gw?'gw':undefined},name,j));
    result[name]={};
    for(const k of ['total','dmg','heal','conq','triumph','death','cd','shield','low','aa','q','initial']){
      const value=xs.reduce((a,x)=>a+x[k],0)/5;
      assert(Number.isFinite(value));
      result[name][k]=+value.toFixed(3);
    }
    if(!page.includes(8010))assert.equal(result[name].conq,0);
  }
  return {build,gw,variant,result};
}
if(!isMainThread)parentPort.on('message',job=>parentPort.postMessage(run(job)));
else{
  const jobs=[],rows=[];let next=0;
  for(const build in builds)for(const gw of [false,true])for(const variant in pages)jobs.push({build,gw,variant});
  await Promise.all(Array.from({length:10},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function send(){
      if(next===jobs.length){w.terminate();resolve();return}
      const i=next++;
      w.once('message',r=>{rows[i]=r;send()});w.postMessage(jobs[i]);
    }
    w.on('error',reject);send();
  })));
  assert(rows.some(r=>r.result.frontline.conq>0));
  writeFileSync('../reports/aatrox/runes.json',JSON.stringify({builds,pages,rows}));
  console.log(jobs.length*40,'fights');
}
