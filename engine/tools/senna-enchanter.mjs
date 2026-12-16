import {loadChampion,loadGameData,loadEffectCards} from '../src/load-node.ts';
import {Sim,FightOver} from '../src/combat/sim.ts';
import {KITS} from '../src/combat/kits/index.ts';
import {installProcs} from '../src/combat/procs.ts';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const data=loadGameData(),cards=loadEffectCards(),champion=loadChampion('Senna');
// Keep the normal item formula and proc chain but drive Consonance from a clock.
const clockCards=new Map(cards),key='item:2530';
clockCards.set(key,{...cards.get(key),procs:cards.get(key).procs.filter(p=>p.on==='hurt')});
const candidates={B:3153,M:6617,R:3107,D:6621,N:6675,A:3504,L:3190,K:3222,G:3124,S:6616};
const rebase=process.argv.includes("--souls");
function fight(build,limit,phase,{hpFrac=.55,tank=false,spread=false,window=3,legacy=false,half=false,ult=true,active=true,level,souls,support=3870,budget=Infinity}={}){
 level??=[12,15,18][build.length];souls??=(rebase?[100,150,200]:[80,120,160])[build.length];
 const R=level>=16?3:2,W=Math.min(5,level-6-R);
 const ids=[...[...build].map(k=>candidates[k]),2530,6620].sort((a,b)=>a-b);
 const hp=(tank?3400:1500)+(level-9)*(tank?250:150),armor=(tank?150:60)+(level-9)*(tank?12:5);
 const s=new Sim(data,legacy?cards:clockCards,{champion,level,ranks:{Q:5,W,E:level-5-W-R,R},quest:'support',items:[...ids,3158,support],
 runes:[5005,5008,5011],state:{'champion:Senna':{souls}}},
 KITS.Senna,[{hp,bonusHp:tank?1600:0,armor,mr:tank?130:50,champion:true}],{endOnKill:false,distance:550,movement:'stand',assumeNearby:false,crit:'expected'});
 const h=s.heal.bind(s),b=s.shield.bind(s),q=[],aa=[];
 s.heal=(k,l,v,a,r)=>{h(k,l,v,a,r);if(k==='champion:Senna'&&!a&&(!half||q.length%2===0))h(k,l,v,true)};
 s.shield=(k,l,v,o)=>{b(k,l,v,o);if(k==='champion:Senna'&&!o?.ally)b(k,l,v,{...o,ally:true})};
 installProcs(s);s.deadline=20;s.fire({point:'start',tags:[],effectiveness:1,instance:0});
 if(!legacy)for(let t=phase;t<20;t++)s.at(t,()=>{
   if(s.now-(s.damages.at(-1)?.t??-Infinity)<=window)
    s.fire({point:'hurt',source:key,tags:[],effectiveness:1,instance:0});
 });
 let used=0,id=0;
 function cast(x){
  s.currentAction=x;s.activation=++id;
  s.kit.actions[x](s,{do:x});
  const end=s.busyUntil;s.runUntil(Math.min(20,end));
  if(end>20)return;
  if(x==='Q'){used=0;q.push(s.now)}
  if(x==='AA'){used++;aa.push(s.now)}
 }
 const advance=s.runUntil.bind(s);
 s.target.damageTaken=hp*(1-hpFrac);
 s.runUntil=t=>{advance(t);s.target.damageTaken=hp*(1-hpFrac)};
 try{
  if(active)for(const i of ids)if([3107,3190,3222].includes(i))s.useActive('item:'+i);
  cast('W');cast('Q');if(limit)cast('AA');if(ult)cast('R');
  while(s.now<20-1e-6&&id<100){
   const next=x=>s.mana>=s.manaCost(x)?s.cooldownUntil[x]??0:Infinity;
   const aaAt=used>=limit||aa.length>=budget?Infinity:Math.max(s.nextAttackAt,spread&&used?q.at(-1)+used*3:0);
   if(next('Q')<=s.now+1e-6)cast('Q');
   else if(next('W')<=s.now+1e-6)cast('W');
   else if(aaAt<=s.now+1e-6)cast('AA');
   else s.runUntil(Math.min(20,next('Q'),next('W'),aaAt));
  }
 }catch(e){if(!(e instanceof FightOver))throw e}
 s.finish();assert(id<100&&!s.warnings.length);
 const heals=s.heals.filter(x=>x.ally),shields=s.shields.filter(x=>x.ally);
 const total=(xs,f)=>xs.reduce((a,x)=>a+f(x),0);
 const src=k=>total(heals,x=>x.key===k?x.final:0);
 const heal=total(heals,x=>x.final),shield=total(shields,x=>x.amount);
 const avg=total(heals,x=>x.final*Math.min(1,(20-x.t)/5))+total(shields,x=>x.amount*Math.min(1,(20-x.t)/5));
 assert(aa.length<=limit*q.length&&s.mana>0);
 return {qt:q.map(t=>+t.toFixed(2)),heal,shield,sum:heal+shield,avg,aa:aa.length,q:q.length,dps:total(s.damages,x=>x.final)/20,
  helia:src('item:6620'),diadem:src(key),redemption:src('item:3107'),qheal:src('champion:Senna'),ticks:heals.filter(x=>x.key===key).length};
}
const rows=[];
const builds=['',...Object.keys(candidates)];
for(const [i,a] of Object.keys(candidates).entries())for(const b of Object.keys(candidates).slice(i+1))builds.push(a+b);
const cases={base:{},...(rebase?{bloodsong:{support:3877}}:{}),four:{budget:4},tank:{tank:true},spread:{spread:true},legacy:{legacy:true},short:{window:2},long:{window:5},half:{half:true},noR:{ult:false},cooldown:{active:false},low:{hpFrac:.25},high:{hpFrac:.85},mid:{level:14,souls:rebase?130:90}};
for(const build of builds)for(const [mode,opts] of Object.entries(cases)){
 if(mode!=='base'&&!['B','M','R','D','BD','MD','RD','BR','MR','DN','BN','RN'].includes(build))continue;
 for(const limit of [0,1,2,3,4,5,6,99]){
  const runs=Array.from({length:opts.legacy?1:10},(_,i)=>fight(build,limit,(i+.5)/10,opts));
  const stats=Object.fromEntries(Object.keys(runs[0]).filter(k=>k!=='qt').map(k=>[k,Math.round(runs.reduce((a,x)=>a+x[k],0)/runs.length)]));
  rows.push({build,mode,limit,qt:runs[0].qt,...stats});
 }
}
mkdirSync('../reports/senna',{recursive:true});
writeFileSync(rebase?'../reports/senna/enchanter-souls.json':'../reports/senna/enchanter.json',JSON.stringify({candidates,cases,rows}));
console.log(rows.length);
