import {fight} from './ryze.mjs';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
const base=[6657,3040],hat=[...base,3089];
const stages={
  two:[base,{level:13,minute:19,stacks:8}],
  three:[hat,{level:15,minute:25}],
  void:[[...hat,3135,3150],{}],crypt:[[...hat,3137,3150],{}],
  high:[[2503,3040,3089,3137,4629],{}]
};
const variants={standard:{},slow:{opening:'QWQEQ'},root:{opening:'QEWQ'},speed:{opening:'QWEQ'},spells:{},priority:{preferE:.35},fast:{wDelay:0}};
const jobs=[];
for(const stage in stages)for(const boot of [3175,3171,3170,3173])
  for(const mr of [60,120,200])for(const mode of mr===120?Object.keys(variants):['standard'])
    jobs.push({stage,boot,mr,mode});
function run(j){
  const {stage,boot,mr,mode}=j,[items,setup]=stages[stage];
  const sim=(t,dps=0,magic=.4)=>fight([...items,boot],[30000,150,mr,t,dps,1],mode==='spells'||t===2?'spells':'weave',false,1,true,{...setup,...variants[mode],magic,protectFlux:true});
  const burst=sim(2),r=sim(12);
  const ts=Array.from({length:25},(_,i)=>6+i*.25);
  const samples=ts.map(t=>sim(t));
  const avg=fn=>Math.round(samples.reduce((sum,x,i)=>sum+fn(x,ts[i]),0)/ts.length);
  const row={...j,ah:r.ah,ms:r.ms,endMS:r.endMS,ap:r.ap,burst:burst.damage,dps:avg((x,t)=>x.damage/t),aa:avg(x=>x.aa),timeline:samples.map(x=>x.damage),casts:r.casts,trace:r.trace};
  if(mr===120&&mode==='standard'){
    for(const magic of [.4,.8]){
      let lo=0,hi=3000;
      while(hi-lo>1){
        const m=Math.floor((lo+hi)/2),s=sim(8,m,magic);
        if(s.dead!==null||s.low<1)hi=m;else lo=m;
      }
      row[magic===.4?'mixed':'apLimit']=lo;
    }
  }
  return row;
}
if(isMainThread){
  const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,k)=>k%10===i)});
    w.once('message',resolve);w.once('error',reject);
  })))).flat();
  writeFileSync('../reports/ryze/boots.json',JSON.stringify({stages,variants,rows}));
  for(const stage in stages)for(const boot of [3175,3171,3170,3173]){
    const get=(mode='standard',mr=120)=>rows.find(x=>x.stage===stage&&x.boot===boot&&x.mode===mode&&x.mr===mr);
    const r=get();
    console.log(stage,boot,r.ah,r.ap,r.burst,...[60,120,200].map(m=>get('standard',m).dps),r.mixed,r.apLimit,'rot',...Object.keys(variants).map(m=>get(m).dps));
  }
}else parentPort.postMessage(workerData.map(run));
