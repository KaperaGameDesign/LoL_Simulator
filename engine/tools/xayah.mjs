// Run from engine with node --experimental-strip-types --no-warnings tools/xayah.mjs
import { loadChampion, loadGameData, loadEffectCards } from '../src/load-node.ts';
import { Sim } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { installProcs } from '../src/combat/procs.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const data=loadGameData(), cards=loadEffectCards(), champion=loadChampion('Xayah');
const ids={Pick:1037,YT:3032,ER:3508,IE:3031,PD:3046,N:6675,LDR:3036,SR:3095,RH:3085,SB:6673,
  BT:3072,GA:3026,Bork:3153,Kr:6672,Hex:2523,Shiv:3087,Maw:3156,DD:6333,Vol:6699};
const levels=[0,9,12,15,16,18,18];
const ranks={9:[1,2,5,1],12:[1,4,5,2],15:[3,5,5,2],16:[3,5,5,3],18:[5,5,5,3]};
const front={9:[2100,85,350],12:[2800,115,600],15:[3550,150,950],16:[3900,170,1100],18:[4500,190,1300]};
const soft={9:[1450,55,0],12:[1850,70,0],15:[2200,85,0],16:[2400,90,0],18:[2700,100,0]};
const sum=arr=>arr.reduce((v,d)=>v+d.final,0);
const sec=v=>+v.toFixed(2);
const windows=[5,6,7,9,10,11,14,15,16,19,20];
const dps=(hits,t)=>sum(hits.filter(d=>d.t<=t))/t;
function fight(names,{level=levels[names.length],yun=25,mode='open',need=3,cap=20,legend=9104,
  stacks=level===9?6:10,charged=true,boot=3006,target=front[level],useQ=true,tempo=true,split=false,access=3,pom=false,lane=false,manaPct=60}={}){
  const [Q,W,E,R]=ranks[level], [hp,armor,bonusHp]=target;
  const items=[...names.map(n=>ids[n]),boot].filter(Boolean);
  const s=new Sim(data,cards,{champion,level,ranks:{Q,W,E,R},quest:'bot',items,
    runes:[...(pom?[8009]:[]),...(tempo?[8008]:[]),legend,5005,5008,5001],
    state:{['rune:'+legend]:{legend:stacks},'item:3032':{crit:yun},'item:3095':{charged},'item:6699':{charged}}},
    KITS.Xayah,{hp,armor,bonusHp,mr:50},{endOnKill:false,distance:500,movement:'stand',crit:'expected'});
  installProcs(s);
  const gold=items.reduce((a,id)=>a+data.items[id].price.total,0);
  const crit=Math.round(s.stat('critChance')*100);
  const sustained=['open','gap'].includes(mode);
  // For repeated DPS keep %HP effects at one reference, never on a corpse.
  if(sustained){
    const damage=s.damage.bind(s);
    s.damage=(...args)=>{const hit=damage(...args);s.target.damageTaken=hp*.45;return hit;};
    s.target.damageTaken=hp*.45;
  }
  s.deadline=20;
  s.fire({point:'start',tags:[],effectiveness:1,instance:0});
  const initialAS=+s.stat('attackSpeed').toFixed(3);
  const maxMana=s.stat('mana');
  if(lane)s.mana=maxMana*manaPct/100;
  const startMana=s.mana;
  let refund=0;
  if(lane){
    const restore=s.restoreMana.bind(s);
    s.restoreMana=amount=>{const before=s.mana;restore(amount);refund+=s.mana-before;};
  }
  let id=0;
  const casts={AA:[],W:[],Q:[],E:[],R:[]};
  // The HUD counter only updates on placement/recall. Expire feathers even between casts.
  let planted=[];
  const counter=s.counter.bind(s);
  s.counter=(key,v)=>{
    if(key==='Feathers'){
      if(!v)planted=[];
      else {
        planted=planted.filter(t=>t>s.now+1e-9);
        while(planted.length<v)planted.push(s.now+s.dv('P','PFeatherDuration'));
      }
    }
    counter(key,v);
  };
  const feathers=()=>planted.filter(t=>t>s.now+1e-9).length;
  const cast=x=>{
    s.currentAction=x;s.activation=++id;
    casts[x].push(sec(s.now));
    s.kit.actions[x](s,x==='E'?{do:x,feathers:cap}:{do:x});
    s.runUntil(Math.min(20,Math.max(s.now,s.busyUntil)));
    assert(id<160);
  };
  if(!sustained && mode!=='kill'){
    // Wait for projectiles to land before recalling.
    for(const x of (mode==='poke'?['Q','AA']:['Q','AA','W','AA'])){
      if(x==='AA')s.runUntil(Math.max(s.now,s.nextAttackAt));
      cast(x);
    }
    const n=mode==='poke'?3:4;
    while(feathers()<n && s.nextEvent()<4)s.runUntil(s.nextEvent());
    assert.equal(feathers(),n);
    if(mode==='ult') {cast('R');assert.equal(feathers(),9);}
    cast('E'); s.runUntil(5);
  }else{
    // AA -> W reset, then weave Q between attacks. All inputs pause outside access windows.
    cast('AA');cast('W');
    let loops=0;
    while(s.now<20-1e-8 && !(mode==='kill' && s.target.damageTaken>=hp)){
      assert(++loops<2000);
      const t=s.now, phase=t%5;
      if(mode==='gap' && phase>=access){s.runUntil(Math.min(20,t-phase+5));continue;}
      const ready=x=>s.mana>=s.manaCost(x)?s.cooldownUntil[x]??0:Infinity;
      const floor=split && casts.E.length===0 ? 2 : 0;
      const e=feathers()>=need?Math.max(floor,ready('E')):Infinity;
      const q=useQ?ready('Q'):Infinity,w=ready('W'),a=s.nextAttackAt;
      if(e<=t)cast('E');
      else if(a<=t)cast('AA');
      else if(w<=t)cast('W');
      else if(q<=t)cast('Q');
      else s.runUntil(Math.min(e,a,w,q,s.nextEvent(),20));
    }
  }
  assert(!s.warnings.length,s.warnings.join());
  const hits=s.damages.filter(d=>d.target===0);
  const own=x=>hits.filter(d=>d.key==='champion:Xayah:'+x);
  const er=hits.filter(d=>d.key==='item:3508');
  const times=arr=>arr.map(x=>sec(x.t)).join('/');
  let total=0; const killed=hits.find(x=>(total+=x.final)>=hp);
  const mean=ts=>Math.round(ts.reduce((z,t)=>z+dps(hits,t),0)/ts.length);
  return {build:names.join('+'),level,mode,hp,armor,bonusHp,need,cap,access,split,yun,legend,stacks,boot,charged,tempo,useQ,gold,crit,
    dmg:Math.round(sum(hits)),kill:!sustained&&killed?sec(killed.t):'',avg:mean(windows),early:mean([5,6,7]),dmg3:Math.round(dps(hits,3)*3),
    ...Object.fromEntries([5,10,15,20].map(t=>['dps'+t,Math.round(dps(hits,t))])),
    AA:own('AA').length,W:casts.W.join('/'),Q:casts.Q.join('/'),E:casts.E.join('/'),
    feathers:Object.values(Object.groupBy(own('E'),d=>d.t)).map(a=>a.length).join('/'),
    E_damage:Math.round(sum(own('E'))),ER:times(er),ER_damage:Math.round(sum(er)),mana:Math.round(s.mana),...(lane?{initialAS,pom,manaPct,maxMana,refund:Math.round(refund),spentNet:Math.round(startMana-s.mana)}:{})};
}
const out='../reports/xayah';
mkdirSync(out,{recursive:true});
const save=(name,rows)=>writeFileSync(out+'/'+name+'.csv',[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(a=>a.join(',')).join('\n')+'\n');
const laneRows=[];
for(const [level,builds] of [[9,['YT','ER','SR']],[12,['YT N','ER N','SR N','YT IE','ER IE']]]){
  for(const name of builds)for(const boot of [null,3006])for(const mode of ['poke','burst','open','gap']){
    for(const pom of [false,true])for(const charged of name.includes('SR')?[true,false]:[true]){
      for(const manaPct of mode==='gap'?[30,60]:[60])laneRows.push(fight(name.split(' '),{lane:true,manaPct,pom,boot,mode,charged,level,
        target:['poke','burst'].includes(mode)?soft[level]:front[level]}));
    }
  }
}
save('lane',laneRows);
if(process.argv.includes('--lane'))process.exit(0);
const results=[];
function test(names,o={}){
 const row=fight(names,o);
 results.push(row);return row;
}
const core=['YT PD IE','YT N IE','ER PD IE','ER N IE','YT ER IE','YT IE LDR','ER IE LDR','YT ER N','YT ER PD','YT N LDR','N IE LDR'];
for(const name of core)for(const n of [3,4,6]){
 const names=name.split(' ');
 if(n>3&&(!name.endsWith('IE')||names.includes('LDR')))continue;
 if(n>3)names.push('LDR');
 if(n===6)names.push('BT','GA');
 for(const mode of ['poke','ult','burst','kill'])test(names,{mode,target:soft[levels[n]]});
 for(const mode of ['open','gap']){
   for(const need of [3,5,7])test(names,{mode,need});
   test(names,{mode,cap:3});
   if(mode==='gap')test(names,{mode,access:1.5,cap:3});
   if(n===3)test(names,{mode,target:soft[15]});
   test(names,{mode,split:true});
   test(names,{mode,useQ:false});
   test(names,{mode,legend:9105});
   test(names,{mode,tempo:false});
   test(names,{mode,boot:3009});
   if(n===6) test(names,{mode,target:[6000,280,2000] ,level:18,cap:4});
 }
}
for(const names of [['YT','IE'],['YT','N'],['ER','N'],['ER','IE'],['YT','ER'],['YT','PD']]){
 for(const mode of ['open','gap']) for(const split of [true,false]) test(names,{mode,split});
}
save('rotations',results);
function* sets(list,n,start=0){
 if(!n){yield [];return;}
 for(let i=start;i<=list.length-n;i++)for(const tail of sets(list,n-1,i+1))yield [list[i],...tail];
}
const sweep=[];
function bench(names,opt={}){
 const level=opt.level??levels[names.length];
 const run=(mode,extra)=>fight(names,{...opt,mode,...extra});
 const a=run('open'), b=run('gap'), short=m=>run(m,{target:soft[level]});
 sweep.push({build:a.build,level,yun:a.yun,gold:a.gold,crit:a.crit,poke:short('poke').dmg,burst:short('burst').dmg,
   kill:short('kill').kill,frontKill:run('kill').kill,early:a.early,open:a.avg,gap:b.avg,limited:run('gap',{cap:3}).avg,
   E:a.E,feathers:a.feathers,ER:a.ER});
}
const pool=['YT','ER','PD','N','IE','LDR','SR','RH','SB','Kr','BT'];
for(let n=1;n<=4;n++)for(const names of sets(pool,n)){
 
 bench(names);
 if(n<3&&names.includes('YT'))for(const yun of [0,12.5])bench(names,{yun});
}
for(const core4 of ['YT PD IE LDR','YT N IE LDR','ER PD IE LDR','ER N IE LDR','YT ER IE LDR']){
 for(const pair of sets(['GA','BT','Bork','Kr','Maw','DD','Vol'],2))bench([...core4.split(' '),...pair]);
}
for(const names of [['YT','N','Pick'],['YT','PD','Pick'],['ER','N','Pick'],['ER','PD','Pick']])bench(names,{level:12});
save('sweep',sweep);
console.log(data.meta.version,results.length,sweep.length);

