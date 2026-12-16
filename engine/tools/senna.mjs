import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Senna');
const conservative=new Map(cards);
const helia=structuredClone(cards.get('item:6620'));
helia.procs.find(p=>p.on==='allyHealed').when=[{notCausedBy:'item:2530'}];
conservative.set('item:6620',helia);
const ad=[2510,2512,2517,2520,2523,3004,3031,3032,3033,3036,3046,3071,3072,3078,3085,3087,3091,3094,3095,3115,3124,3142,3146,3151,3153,3161,3179,3302,3508,3814,6609,6610,6672,6673,6675,6676,6692,6694,6695,6696,6697,6699,9503];
const heals=[2065,2524,2526,3089,3107,3115,3190,3222,3504,4005,4629,6616,6617,6620,6621,3046,3085,3124,6675,3071,3087,3153,2510,3004,3078,3146,3151,3003,4628,3508,3040];
const rebase=process.argv.includes('--souls');
const stages=rebase?{adc:[[9,40],[12,70],[14,90],[16,110],[17,130],[18,160]],sup:[[9,60],[12,100],[15,150],[18,200]]}:{adc:[[9,20],[12,40],[14,60],[16,80],[17,100],[18,120]],sup:[[9,40],[12,80],[15,120],[18,160]]};
const unique=(xs)=>[...new Set(xs)];
function pool(role,n){
 return unique((role==='heal'?heals:ad).map(i=>n>1?({3003:3040,3004:3042,2526:2530}[i]??i):i))
 .filter(i=>!(role==='sup'&&[2510,3078,3508].includes(i))&&!(n===1&&i===3040));
}
function valid(ids){
 return [[3033,3036,3071,3302,6694],[2510,3078,3508],[3040,3042,2530]].every(group=>ids.filter(i=>group.includes(i)).length<=1)
}
function run({role,ids,boot,souls,yun,support,order},mode){
 const adc=role==='adc',heal=role==='heal',n=ids.length;
 const [level,base]=stages[adc?'adc':'sup'][n-1],R=level>=16?3:level>=11?2:1,W=Math.min(5,level-6-R);
 const items=[...ids,boot??(heal?3158:adc?3006:3009),...(adc?[]:[support??(heal?3870:3877)])];
 const poke=mode==='poke',tank=['tank','killTank'].includes(mode),gap=mode==='gap';
 const hp=(tank?3400:1500)+(level-9)*(tank?250:150),armor=(tank?150:60)+(level-9)*(tank?12:5);
 const s=new Sim(data,mode==="noChain"?conservative:cards,{champion,level,minute:level*2,ranks:{Q:5,W,E:level-5-W-R,R},quest:adc?'bot':'support',items,
 runes:[5005,5008,5011],state:{'champion:Senna':{souls:souls??base},'item:3032':{crit:yun??(n>1?25:0)},'item:3004':{charged:180},'item:2526':{charged:180},'item:3003':{charged:180}}},
 KITS.Senna,[{hp,bonusHp:tank?1600:0,armor,mr:tank?130:50,champion:true}],{endOnKill:false,distance:550,movement:'stand',assumeNearby:false,crit:'expected'});
 // Mirror only Senna's own Q/R onto one ally, passing raw amounts into the normal proc pipeline.
 const h=s.heal.bind(s),b=s.shield.bind(s);
 s.heal=(k,l,v,a,r)=>{h(k,l,v,a,r);if(k==='champion:Senna'&&!a&&l==='Piercing Darkness'&&(mode!=='half'||q.length%2===0))h(k,l,v,true)};
 s.shield=(k,l,v,o)=>{b(k,l,v,o);if(k==='champion:Senna'&&!o?.ally&&l==='Dawning Shadow')b(k,l,v,{...o,ally:true})};
 installProcs(s);s.deadline=poke?4:20;s.fire({point:'start',tags:[],effectiveness:1,instance:0});
 let id=0,q=[],aa=0,w=0;
 function cast(x){
  s.currentAction=x;s.activation=++id;
  s.kit.actions[x](s,{do:x});s.runUntil(Math.min(s.deadline,s.busyUntil));
  if(x==='Q')q.push(+s.now.toFixed(2));if(x==='AA')aa++;if(x==='W')w++;
 }
 if(!poke&&!mode.startsWith('kill')){
  // Standardise current-HP damage between builds. Restore the reference after each action or wait.
  const advance=s.runUntil.bind(s);
  s.target.damageTaken=hp*.45;
  s.runUntil=t=>{advance(t);s.target.damageTaken=hp*.45};
 }
 try{
  for(const i of ids)if([3146,3151,3107,3190,3222].includes(i)&&(!poke||[3146,3151].includes(i)))s.useActive('item:'+i);
  for(const slot of order??['W','Q','AA'])cast(slot);
  if(!poke){
   if(heal||mode==='ult')cast('R');
   while(s.now<20-1e-6&&id<100){
    const t=s.now,off=gap&&t%5>=2.5;
    const next=x=>s.mana>=s.manaCost(x)?s.cooldownUntil[x]??0:Infinity;
    if(next('Q')<=t+1e-6)cast('Q');
    else if(next('W')<=t+1e-6)cast('W');
    else if(!off&&s.nextAttackAt<=t+1e-6)cast('AA');
    else s.runUntil(Math.min(20,next('Q'),next('W'),off?t-t%5+5:s.nextAttackAt));
   }
  }
 }catch(e){if(!(e instanceof FightOver))throw e}
 const end=s.now;if(poke)s.runUntil(4);s.finish();assert(id<100);
 const sum=(xs,f)=>Math.round(xs.filter(x=>x.ally).reduce((a,x)=>a+f(x),0));
 const dmg=t=>s.damages.reduce((a,x)=>a+(x.t<=t?x.final:0),0);
 let total=0;const death=s.damages.find(x=>(total+=x.final)>=hp);
 assert(!s.warnings.length,s.warnings.join());
 return {ttk:mode.startsWith('kill')?death?.t??null:undefined,d:Math.round(dmg(20)/(poke?1:20)),h:sum(s.heals,x=>x.final),b:sum(s.shields,x=>x.amount),q,aa,w,m:Math.round(s.mana),
 ...(poke?{end,cost:ids.reduce((a,i)=>a+data.items[i].price.total,0),as:+s.stat('attackSpeed').toFixed(2),crit:Math.round(100*s.stat('critChance')),warnings:s.warnings}:{}),
 ...(heal?{helia:sum(s.heals,x=>x.key==='item:6620'?x.final:0),bubbles:s.log.filter(x=>x.source==='item:3870'&&x.ally).length,qh:sum(s.heals,x=>x.key==='champion:Senna'?x.final:0),rh:sum(s.shields,x=>x.key==='champion:Senna'?x.amount:0)}:{})};
}
function test(j){
 const r={...j};for(const m of ['poke','long','gap',...(j.role==='heal'?['half','noChain']:['tank','kill','killTank','ult'])])r[m]=run(j,m);
 return r;
}

const best=(rows,f,k=1)=>[...rows].sort((a,b)=>f(b)-f(a)).slice(0,k);
const value=m=>r=>r[m].h+r[m].b;
const goals=role=>role==='heal'?[value('long'),value('gap'),r=>r.long.h,r=>r.gap.h]:['long','gap','tank','poke'].map(m=>r=>r[m].d);
if(!isMainThread)parentPort.on('message',jobs=>parentPort.postMessage(jobs.map(test)));
else {
 const workers=Array.from({length:10},()=>new Worker(new URL(import.meta.url),{argv:process.argv.slice(2)}));
 const batch=async jobs=>(await Promise.all(workers.map((w,i)=>new Promise((res,rej)=>{
 w.once('message',res);w.removeAllListeners('error');w.once('error',rej);w.postMessage(jobs.filter((_,k)=>k%workers.length===i));
 })))).flat();
 const rows=[];
 for(const role of ['sup','adc','heal']){
 let seeds=[[]];
 for(let n=1;n<=(role==='adc'?6:4);n++){
 const p=pool(role,n),map=new Map;
 for(const seed of seeds)for(const i of p){
 const ids=unique([...seed.map(x=>({3003:3040,3004:3042,2526:2530}[x]??x)),i]).sort((a,b)=>a-b);
 if(ids.length===n&&valid(ids))map.set(ids.join(),{ids,role});
 }
 const forced=role==='heal'?
 [[6620,2530,6617,6621],[6620,2530,3107,6621],[6620,2530,6675,6621],[6620,2530,3504,6621],[6620,2530,6617,3107],[6620,2530,3124,6621],[6620,2530,3190,6621]]:
 [[3153,3302,3124,6672,3032,3031],[3153,3036,3124,6672,3032,3031],[3087,3071,3031,3046,6672,3124],[3071,3153,3124,3031,6672,3032],[3071,3087,6675,3031,6672,3124],[3071,3087,3094,3031,6672,3124],[3071,3087,3153,3124,3031,6672],[3071,3087,3124,3031,6672,3153],[6672,3032,3031,3036,3046,3072],[3153,3302,6672,3124,3032,3031],[3153,3302,3124,3031,3032,6672],[3153,3302,3124,6675,3032,3031]];
 for(const path of forced){
 const ids=path.slice(0,n).sort((a,b)=>a-b);
 map.set(ids.join(),{ids,role});
 }
 if(rebase)for(const r of JSON.parse(readFileSync('../reports/senna/results.json')).rows)if(r.role===role&&r.ids.length===n)map.set(r.ids.join(),{ids:r.ids,role});
 const group=await batch([...map.values()]);rows.push(...group);
 const selected=unique(goals(role).flatMap(f=>best(group,f,4)));
 seeds=(n===1?group:selected).map(r=>r.ids);
 console.log(role,n,group.length,selected[0].ids);
 mkdirSync('../reports/senna',{recursive:true});writeFileSync('../reports/senna/results'+(rebase?'-souls':'')+'.json',JSON.stringify({stages,rows}));
 }
 }
const openings=[];
for(const role of ['heal','sup','adc'])for(const ids of role==='heal'?[[6620],[2530,6620],[3107,6620]]:[[3153],[6672],[3071],[3087],[6699],[3153,3302],[3153,3124,3302]]){
 for(const order of [['W','Q','AA'],['W','AA','Q'],['AA','Q','W'],['W','Q','AA','R']]){
 const result=run({role,ids,order},'poke');
 openings.push({role,ids,order,result});
 }
}
writeFileSync('../reports/senna/openings'+(rebase?'-souls':'')+'.json',JSON.stringify(openings));
 const extra=[];
 for(const role of ['sup','adc','heal']){
 const sets=role==='heal'?[[2530,6620],[2530,6617,6620,6621],[2530,3153,6620,6621],[2530,3107,6620,6621]]:
 [[3153,3302],[3071,3087],[3031,3032],[3032,3302],[3124,3153,3302],[3032,3124,3153,3302],[3124,3153,3302,6672]];
 for(const ids of sets){
 for(const boot of [3006,3009,3158])extra.push({role,ids,boot});
 if(ids.includes(3032))extra.push({role,ids,yun:0});
 if(role==='heal')for(const support of [3877,3876,3871,3869])extra.push({role,ids,support});
 if(ids.length===4)for(const souls of [60,100,140])extra.push({role,ids,souls});
 }
 }
 writeFileSync('../reports/senna/checks'+(rebase?'-souls':'')+'.json',JSON.stringify(await batch(extra)));
 for(const w of workers)await w.terminate();
}
