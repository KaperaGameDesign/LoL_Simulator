import {sim,pool,legal,targets,spell} from './senna-full.mjs';
import {loadGameData} from '../src/load-node.ts';
import {readFileSync,writeFileSync} from 'node:fs';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
const items=loadGameData().items,dir='../reports/senna/';
if(isMainThread){
 const old=JSON.parse(readFileSync(dir+'full-souls.json')),jobs=new Map();
 function add(role,ids,level=18,souls=role==='sup'?200:160){
  ids=[...ids].sort((a,b)=>a-b);
  if(!legal(ids)||ids.some(i=>!items[i].inStore&&!(i===3042&&level>=12)))return;
  jobs.set(role+level+ids.join(),{role,level,souls,ids,cost:ids.reduce((a,i)=>a+items[i].price.total,0)});
 }
 for(const role of ['sup','adc'])for(const {ids} of old[role].rows)add(role,ids);
 const p=[...pool.filter(i=>!spell.includes(i)),6698,2524,3190,6620];
 const core=[2520,2523,3036,3071,3087,3094,3142,3151,3153,3179,6694,6695,6696,6699,6672,3031,3124];
 for(const i of p){
  add('sup',[i],9,60);
  for(const j of p){
   add('sup',[i,j],12,100);
   for(const k of core)if(core.includes(j)){
    add('sup',[i,j,k],15,150);
    for(const l of core)add('sup',[i,j,k,l]);
   }
  }
 }
 for(const i of p)for(const j of core)for(const k of [3036,6694,3302])for(const base of [[2520,3179,6699],[3153,3124,6672],[3031,3153,6699]])add('adc',[...base,k,i,j]);
 // Spend leftover gold on a Long Sword, Pickaxe or Dirk where slots allow it.
 for(const j of [...jobs.values()])if(j.role==='sup'&&j.level<18){
  for(const id of [1036,1037,3134])if(j.cost+items[id].price.total<=({9:3000,12:6000,15:9000})[j.level])
   add(j.role,[...j.ids,id],j.level,j.souls);
 }
 const list=[...jobs.values()];console.log(list.length);
 const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
 const w=new Worker(new URL(import.meta.url));w.on('error',reject);w.on('message',x=>{resolve(x);w.terminate()});w.postMessage(list.filter((_,k)=>k%10===i))
 })))).flat();
 writeFileSync(dir+'kite.json',JSON.stringify(rows));
}else parentPort.once('message',jobs=>parentPort.postMessage(jobs.map(j=>{
 const [hp,ar]=({9:[1550,60],12:[2000,75],15:[2400,90],18:[2850,105]})[j.level];
 targets.soft=[hp,ar,50,0];targets.front=j.level===18?[4200,170,95,1200]:[hp*1.45,ar*1.6,75,hp*.35];
 return {...j,qa:sim(j,'qa'),cold:sim({...j,cold:true},'qa'),front:sim(j,'qa','front'),gap:sim(j,'gap','front').d}
})));
