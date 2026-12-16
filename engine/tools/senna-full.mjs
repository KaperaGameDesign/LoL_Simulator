import {pathToFileURL} from 'node:url';
import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import assert from 'node:assert/strict';
const rebase=process.argv.includes('--souls'),counts=rebase?{sup:200,adc:160}:{sup:160,adc:120};
const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Senna');
const pool=[2510,2512,2517,2520,2523,3026,3031,3032,3033,3036,3042,3046,3071,3072,3073,3078,3085,3087,3091,3094,3095,3115,3124,3139,3142,3146,3151,3153,3156,3161,3179,3181,3302,3508,3814,6609,6610,6672,6673,6675,6676,6692,6694,6695,6696,6697,6699,9503];
const pen=[3033,3036,3071,3302,6694],spell=[2510,3078,3508];
const legal=ids=>new Set(ids).size===ids.length&&[pen,spell].every(g=>ids.filter(i=>g.includes(i)).length<=1);
const targets={soft:[2850,105,50,0],front:[4200,170,95,1200],tank:[5650,258,130,1600]};
export function sim({role,ids,souls,boot,yun=25,unseen=false,cold=false,level=18,tear=0,measure},mode,target='soft',life=.55){
 const adc=role==='adc',burst=mode==='burst',kill=mode==='kill',gap=mode==='gap',limit=mode==='two'?2:99;
 const [hp,armor,mr,bonusHp]=targets[target],items=[...ids,boot??(adc?3006:3009),...(adc?[]:[3877])];
 const R=level>=16?3:level>=11?2:1,W=Math.min(5,level-6-R);
 const s=new Sim(data,cards,{champion,level,minute:38,ranks:{Q:5,W,E:level-5-W-R,R},quest:adc?'bot':'support',items,
 runes:[5005,5008,5011],state:{...Object.fromEntries([3087,3094,3095,6699].map(i=>['item:'+i,{charged:!cold}])), 'champion:Senna':{souls:souls??counts[role]},'item:3004':{charged:tear},'item:3032':{crit:yun},'item:3179':{unseen}}},
 KITS.Senna,[{hp,bonusHp,armor,mr,champion:true}],{endOnKill:false,distance:550,movement:'stand',assumeNearby:false,crit:'expected'});
 installProcs(s);s.deadline=20;s.fire({point:'start',tags:[],effectiveness:1,instance:0});
 let id=0,q=0,aa=0,used=0;
 const crit=Math.round(s.stat('critChance')*100);
 function cast(x){
  s.currentAction=x;s.activation=++id;
  s.kit.actions[x](s,{do:x});
  const end=s.busyUntil;s.runUntil(Math.min(20,end));
  if(end>20)return;
  if(x==='Q'){used=0;q++}
  if(x==='AA'){used++;aa++}
 }
 if(!burst&&!kill&&mode!=='qa'){
  // Bring the dummy back to reference HP after actions and waits. TTK uses natural HP loss.
  const advance=s.runUntil.bind(s);
  s.target.damageTaken=hp*(1-life);
  s.runUntil=t=>{advance(t);s.target.damageTaken=hp*(1-life)};
 }
 let poke=0;
 try{
  if(mode==='qa'){
   cast('Q');cast('AA');s.runUntil(2);
   measure?.(s);
   assert(!s.warnings.length,s.warnings.join());
   return Math.round(s.damages.reduce((a,x)=>a+x.final,0));
  }
  for(const i of ids)if([3146,3151].includes(i))s.useActive('item:'+i);
  cast('W');cast('Q');cast('AA');
  if(burst){
   const cutoff=s.now+.9;cast('R');s.runUntil(4);
   // R lands one second plus missile travel after AA. No R pre-hit effects for this pool.
   poke=s.damages.filter(x=>x.t<cutoff).reduce((a,x)=>a+x.final,0);
  }else while(s.now<20-1e-6&&id<100&&(!kill||s.target.damageTaken<hp)){
   const next=x=>s.mana>=s.manaCost(x)?s.cooldownUntil[x]??0:Infinity;
   const aaAt=mode==='six'&&aa>=6?Infinity:used>=limit?Infinity:gap&&s.now%5>=2.5?s.now-s.now%5+5:s.nextAttackAt;
   if(next('Q')<=s.now+1e-6)cast('Q');
   else if(next('W')<=s.now+1e-6)cast('W');
   else if(aaAt<=s.now+1e-6)cast('AA');
   else s.runUntil(Math.min(20,next('Q'),next('W'),aaAt));
  }
 }catch(e){if(!(e instanceof FightOver))throw e}
 s.finish();assert(id<100&&!s.warnings.length,s.warnings.join());
 let total=0,death,early=0,ten=0;
 for(const x of s.damages){
  total+=x.final;if(!death&&total>=hp)death=x.t;
  if(x.t<=5)early+=x.final;if(x.t<=10)ten+=x.final;
 }
 if(kill)return death?+death.toFixed(3):null;
 if(burst)return {p:Math.round(poke),r:Math.round(total),crit};
 return {d:Math.round(total/20),five:Math.round(early/5),ten:Math.round(ten/10),q,aa};
}
function test(j){
 const r={...j,...sim(j,'burst'),...sim(j,'long','front')};
 if(j.detail)Object.assign(r,{soft:sim(j,'long').d,tank:sim(j,'long','tank').d,gap:sim(j,'gap','front').d,two:sim(j,'two','front').d,
  ttk:Object.keys(targets).map(t=>sim(j,'kill',t)),low:sim(j,'long','front',.25).d,high:sim(j,'long','front',.85).d});
 return r;
}
const core=[3031,3032,3036,3046,3071,3087,3124,3153,3302,6672,6675,6699,2520,3179,6676,3042];
const manual=[
 [3071,3087,3094,3031,6672,3046],[3071,3087,3046,3031,6672,3124],[3071,3153,3124,3031,6672,3032],
 [3071,3153,3124,6672,3031,3032],[3071,3087,3153,3124,6672,3031],[3071,3153,6675,3124,6672,3031],
 [3032,3124,3153,3302,6672,3031],[6672,3124,3153,3302,3032,3031],[3031,3124,3153,3036,6672,3032],
 [3032,3031,3036,3046,3072,6672],[3032,3031,3036,6672,3046,3124],[3031,6672,3036,3153,3032,3124],
 [2520,6699,3036,3179,3031,6695],[2520,6699,3036,3031,3179,6676],[3042,3071,3087,3094,3031,6672],
 [3031,6672,3302,3153,3124,3032],[3032,3031,6672,3302,3124,3153],[3071,3087,6675,3031,3042,6672],
 [3031,6672,3302,3032,3153,3124],[3031,3124,3153,3302,6672,3032],[3124,3153,3302,6675,6672,3031],
 [2520,6699,3036,3153,3031,6672],[3031,3036,6699,3153,6672,3032],[3071,3087,3814,6609,3031,6672]];
const out='../reports/senna/';
const key=ids=>[...ids].sort((a,b)=>a-b).join('-');
export {pool,legal,targets,spell};
if(pathToFileURL(process.argv[1]).href!==import.meta.url){
 // senna-kite.mjs drives the simulation
}else if(process.argv.includes('--checks')){
 const checks=[];
 const results=JSON.parse(readFileSync(out+(rebase?'full-souls.json':'full.json')));
 for(const role of ['sup','adc']){
 const rows=results[role].rows,seen=new Set();
 const chosen=[...rows].sort((a,b)=>b.p*b.d-a.p*a.d).slice(0,4).concat(['p','r','two','d','gap','soft','five'].flatMap(m=>[...rows].sort((a,b)=>b[m]-a[m]).slice(0,4)));
 for(const {role:which,ids} of [...chosen,...rows.filter(r=>manual.some(xs=>key(xs.slice(0,r.ids.length))===key(r.ids)))]){
 const j={role:which,ids};
 if(seen.has(key(j.ids)))continue;seen.add(key(j.ids));
 checks.push({role,ids:j.ids,two:sim(j,'two','front'),six:sim(j,'six','front'),ambush:sim({...j,unseen:true},'burst'),cost:j.ids.reduce((s,i)=>s+data.items[i].price.total,0)});
 }
 }
 for(const c of checks)assert.equal(c.two.d,results[c.role].rows.find(r=>key(c.ids)===key(r.ids)).two);
 writeFileSync(out+(rebase?'full-checks-souls.json':'full-checks.json'),JSON.stringify(checks));
}else if(!isMainThread)parentPort.on('message',jobs=>parentPort.postMessage(jobs.map(j=>j.d===undefined?test(j):extend(j))));
else{
 mkdirSync(out,{recursive:true});
 const workers=Array.from({length:10},()=>new Worker(new URL(import.meta.url),{argv:process.argv.slice(2)}));
 const batch=async jobs=>(await Promise.all(workers.map((w,i)=>new Promise((res,rej)=>{
 w.once('message',res);w.removeAllListeners('error');w.once('error',rej);w.postMessage(jobs.filter((_,k)=>k%workers.length===i));
 })))).flat();
 const results={pool,core,targets,manual,counts};
 let seed=921;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296)};
 for(const role of ['sup','adc']){
 const n=role==='sup'?4:6,p=pool.filter(x=>role==='adc'||!spell.includes(x));
 const seen=new Set(),rows=[],queue=[];
 function add(ids){
  if(ids.length!==n||!legal(ids)||ids.some(x=>!p.includes(x)))return;
  const k=key(ids);if(seen.has(k))return;seen.add(k);queue.push({role,ids:k.split('-').map(Number)});
 }
 function combos(i,xs){if(xs.length===n)return add(xs);for(let j=i;j<core.length;j++)combos(j+1,[...xs,core[j]])}
 combos(0,[]);const exhaustive=queue.length;
 for(const xs of manual)add(xs.slice(0,n));
 for(const item of p)for(let k=0;k<60;k++){
  const xs=[item];while(xs.length<n){const options=rnd(3)?core:p;const x=options[rnd(options.length)];if(legal([...xs,x]))xs.push(x)}
  add(xs);
 }
 if(rebase)for(const r of JSON.parse(readFileSync(out+'full.json'))[role].rows)add(r.ids);
 const top=(f,k)=>[...rows].sort((a,b)=>f(b)-f(a)).slice(0,k);
 const metrics=[r=>r.p,r=>r.r,r=>r.d,r=>r.five,r=>r.ten,r=>r.p*r.d,r=>r.r*r.d,r=>r.ids.includes(3071)?r.d:0];
 for(let round=0;round<3;round++){
 console.log(role,round,queue.length);
 rows.push(...await batch(queue.splice(0)));
 results[role]={exhaustive,rows};
 if(round<2)for(const r of new Set(metrics.flatMap(f=>top(f,round?2:4))))for(const i of r.ids)for(const x of p)add(r.ids.map(v=>v===i?x:v));
 }
 const chosen=new Set(manual.map(xs=>key(xs.slice(0,n))));
 for(const f of metrics)for(const r of top(f,18))chosen.add(key(r.ids));
 for(const x of p)for(const f of [r=>r.d,r=>r.p])chosen.add(key(top(r=>r.ids.includes(x)?f(r):0,1)[0].ids));
 const detail=rows.filter(r=>chosen.has(key(r.ids))).map(r=>({role,ids:r.ids,detail:true}));
 const extra=[];
 for(const j of detail.slice(0)){
 if(!manual.some(xs=>key(xs.slice(0,n))===key(j.ids))&&!metrics.some(f=>top(f,1)[0].ids===j.ids))continue;
 for(const souls of [60,100,120,140,160,180,200,220,240])extra.push({...j,souls});
 for(const boot of [3006,3009,3158])extra.push({...j,boot});
 if(j.ids.includes(3032))extra.push({...j,yun:0});
 }
 results[role].details=await batch([...detail,...extra]);
 results[role].rows=await batch(rows);
 writeFileSync(out+(rebase?'full-souls.json':'full.json'),JSON.stringify(results));
 }
 for(const w of workers)await w.terminate();
}
function extend(j){

 const cold=sim({...j,cold:true},'burst');
 return {...j,soft:sim(j,'long').d,tank:sim(j,'long','tank').d,gap:sim(j,'gap','front').d,two:sim(j,'two','front').d,cold:cold.p,coldR:cold.r};
}

