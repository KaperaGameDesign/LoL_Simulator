import {fight} from './ryze.mjs';
import {writeFileSync} from 'node:fs';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';

const base=[6657,3040],hat=3089,voidStaff=3135,boots=3175;
const third={level:15,minute:25},jobs=[];
function add(group,name,items,setup,mr=120,boot=boots,style='weave'){
  jobs.push({group,name,ids:[...items,boot],setup,mr,style});
}
const pairs={standard:base,noRod:[2503,3040],noSeraph:[6657,2503]};
for(const [name,items] of Object.entries(pairs)){
  const two={level:13,minute:19,stacks:8};
  add('two',name,items,two);
  add('charging',name,items.map(x=>x===3040?3003:x),{...two,charged:300});
  add('three',name,[...items,hat],third);
  add('equal16',name,[...items,hat],{...third,level:name==='noRod'?16:15});
  add('five',name,[...items,hat,voidStaff,3150],{});
}
const pens={Void:3135,Crypt:3137,Curse:8010};
for(const [name,id] of Object.entries(pens)){
  add('four',name,[...base,hat,id],third);
  for(const [suffix,rest] of Object.entries({only:[],tome:[1052]}))
    add('third',name+suffix,[...base,id,...rest],third);
}
add('third','Deathcap',[...base,hat],third);
add('four','Torch',[...base,hat,2503],third);
for(const mr of [40,60,80,100,120,150,200]){
  for(const [name,items] of Object.entries({rods:[1058,1058,1052],Void:[3135],Crypt:[3137],Deathcap:[hat],VoidTome:[3135,1052]}))
    add('budget',name,[...base,...items],third,mr);
}
for(const [name,id] of Object.entries({Crown:3150,Rift:4633,Torch:2503,Frozen:3110,Zhonya:3157,Banshee:3102,Winter:3121,Abyssal:8020,Cosmic:4629,Storm:4646})){
  const items=[...base,hat,voidStaff,id];
  add('last',name,items,{});
  add('ap',name,items,{magic:.8},120,boots,'root');
}
for(const boot of [boots,3171])for(let mr=20;mr<=300;mr+=5)
  for(const [name,id] of Object.entries({Deathcap:hat,...pens}))
    add('grid',name,[...base,id],third,mr,boot);
function run(j){
  const sim=(t,dps,style=j.style,gw=false)=>fight(j.ids,[16000,150,j.mr,t,dps,1],style,gw,1,false,j.setup);
  const burst=sim(2,0,j.style==='root'?'root':'spells');
  const times=[6,6.5,7,7.5,8,8.5,9,9.5,10];
  const dps=Math.round(times.reduce((acc,t)=>acc+sim(t,0).damage/t,0)/times.length);
  const row={...j,burst:burst.damage,dps};
  if(['grid','budget'].includes(j.group))return row;
  function limit(gw){
    let lo=0,hi=3000;
    while(hi-lo>1){
      const m=Math.floor((lo+hi)/2),s=sim(8,m,j.style,gw);
      if(s.dead!==null||s.low<1)hi=m;else lo=m;
    }
    assert(lo>0&&hi<3000);
    return lo;
  }
  const {hp,ap,mana}=burst;
  return {...row,hp,ap,mana,limit:limit(false),gw:limit(true)};
}
if(isMainThread){
  const rows=(await Promise.all(Array.from({length:10},(_,i)=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,k)=>k%10===i)});
    w.once('message',resolve);w.once('error',reject);
  })))).flat().sort((a,b)=>a.mr-b.mr);
  assert.equal(rows.length,jobs.length);
  writeFileSync('../reports/ryze/path.json',JSON.stringify(rows,null,1));
  console.table(rows.filter(x=>x.group!=='grid').map(({ids,setup,style,...results})=>results));
}else parentPort.postMessage(workerData.map(run));
