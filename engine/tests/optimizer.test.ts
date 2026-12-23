import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, equip, matchesBuild, poolInputs, searchPlan, timeToKill } from '../web/search.js';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { runDuel, runScenario } from '../src/combat/scenario.ts';
import { KITS } from '../src/combat/kits/index.ts';

const data = loadGameData();
const { items } = data;
const deps = { data, cards: loadEffectCards(), kits: KITS, loadChampion };
const graves = { name:'duel', champion:'Graves', level:13, ranks:{Q:5,E:5,W:1,R:2},
  distance:250, target:{hp:3000,armor:75,mr:50}, crit:'expected' as const };

test("Kai'Sa optimizer reports each build's evolutions even for uncast abilities", () => {
  const sc = {...graves, champion:'Kaisa', level:18, ranks:{Q:5,W:5,E:5,R:3}, timeline:[{do:'AA'}]};
  for (const [items, slots] of [[[],[]], [[3031,3046,2510],['Q','E']], [[3089],['W']], [[3031,3089,3046,2510],['Q','W','E']]] as [number[],string[]][]) {
    assert.deepEqual(runScenario({...sc,items,marginal:false},deps).evolvedSlots, slots);
    assert.deepEqual(runDuel({...sc,items},deps).evolvedSlots, slots);
  }
  assert.equal(runScenario({...graves,timeline:sc.timeline},deps).evolvedSlots, undefined);
});

test('duel breaks equal damage ties using survivability and time, without manual DPS', () => {
  const sc={...graves, target:{hp:10,shield:5},assumeNearby:true};
  const fast=runDuel({...sc,timeline:[{do:'Q',targets:3}]},deps);
  const slow=runDuel({...sc,timeline:[{wait:1},{do:'Q'}]},deps);
  const tank=runDuel({...sc,items:[1028],timeline:[{do:'Q'}]},deps);
  assert.equal(fast.damage,15);
  assert.equal(fast.score,fast.maxIncoming);
  assert.equal(fast.duration,tank.duration);
  assert.ok(tank.score>fast.score && fast.score>slow.score);
  assert.ok(compare({...tank,gold:500,order:1},{...fast,gold:1,order:0})<0);
});

test('duel limits incomplete rotations to their share of enemy health and shields', () => {
  const result=runDuel({...graves,target:{hp:3000,shield:100},priority:['AA'],seconds:1},deps);
  assert.equal(result.duration,1);
  assert.ok(result.damage>100 && !result.killed);
  assert.equal(result.score,result.maxIncoming*(result.damage/3100));
  assert.equal(runDuel({...graves,timeline:[{wait:1}]},deps).score,0);
});

test('duel replays effective healing, Grievous Wounds and Lifeline under mixed damage', () => {
  const sc={...graves,priority:['Q','E','AA'],seconds:8,items:[3508,3009,3072]};
  const bt=runDuel(sc,deps), reduced=runDuel({...sc,grievous:true},deps);
  assert.ok(bt.healing>reduced.healing && bt.maxIncoming>reduced.maxIncoming);
  const bow=runDuel({...sc,items:[3508,3009,6673]},deps);
  assert.ok(bow.absorbed>0);
  assert.ok(runDuel({...sc,items:[1031]},deps).maxIncoming>runDuel({...sc,items:[]},deps).maxIncoming);
  assert.ok(runDuel({...sc,items:[1057]},deps).maxIncoming>runDuel({...sc,items:[]},deps).maxIncoming);
});

test('optimizer carries Yun Tal stacks only into selected builds, including zero and partial stacks', () => {
  const source = { inputs: { 'item:3032': {crit:25}, 'champion:Senna': { souls:100 } } };
  for (const crit of [0, 12.5, 25]) {
    const overrides = {'item:3032': {crit}, 'item:6657': {stacks:3}};
    const inputs = poolInputs(source,[3032],overrides);
    assert.deepEqual(inputs, {'item:3032': {crit}, 'champion:Senna': {souls:100}});
    assert.equal(source.inputs['item:3032'].crit,25);
  }
});
const col = { items: [3089, 0, 0, 0, 0, 0, 0], level: 18, perks: [8229, 8226, 8210, 8237],
  secondaryPerks: [{row: 1, id: 8345}, {row: 2, id: 8347}], shards: [5008, 5008, 5001] };

test('optimizer keeps Legend stacks independent and applies only the selected rune override', () => {
  const c = { ...col, inputs: { 'rune:9104': {legend:8} } };
  const overrides = {'rune:9104':{legend:0}, 'rune:9105':{legend:6}, 'item:3032':{crit:12.5}};
  const legends = new Set([9104,9105]);
  const setup = poolInputs(c,[3032],overrides,legends);
  assert.deepEqual(setup,overrides);
  for (const prefix of ['p2','s1']) {
    const plan = searchPlan(c,[],new Set(),{[prefix]:legends});
    assert.equal(plan.total,2);
    for (const r of plan.candidates()) {
      const ids = [...r.perks,...r.secondaryPerks.map(p=>p.id)];
      const applied = poolInputs(c,[3032],overrides,ids);
      assert.equal(applied['rune:9104'].legend,ids.includes(9104) ? 0 : 8);
      assert.equal(applied['rune:9105']?.legend,ids.includes(9105) ? 6 : undefined);
      assert.equal(applied['item:3032'].crit,12.5);
    }
  }
  assert.equal(c.inputs['rune:9104'].legend,8);
});

test('optimizer enumerates unordered sets crossed with rune pages, without changing fixed rows', () => {
  const plan = searchPlan(col, [1,2], new Set([3135,3137,4629,2503]), {
    p0: new Set([8214,8229]), s0: new Set([8304]), h1: new Set([5008,5010]),
  });
  assert.equal(plan.pages, 12);
  assert.equal(plan.total, 72);
  const all = [...plan.candidates()];
  assert.equal(new Set(all.map(({ids,perks,secondaryPerks,shards}) =>
    JSON.stringify([ids,perks,secondaryPerks,shards]))).size, plan.total);
  assert.ok(all.every(x => x.shards[0] === 5008 && x.secondaryPerks[0].row !== x.secondaryPerks[1].row));
  assert.equal(all.filter(x => equip(col, [1,2], x.ids, items)).length, 60);
});

test('optimizer supports rune-only and item-only searches on incomplete pages', () => {
  const empty = { ...col, secondaryPerks: [] };
  assert.deepEqual([...searchPlan(empty, [1], new Set([3135]), {}).candidates()][0].secondaryPerks, []);
  const plan = searchPlan(empty, [], new Set(), {s1:new Set([8345, 8316])});
  assert.equal(plan.total, 2);
  assert.deepEqual([...plan.candidates()].map(x=>x.secondaryPerks[0].id), [8345,8316]);
});

test('optimizer checks locked items, Spellblade, penetration and bot boots', () => {
  for (const ids of [[3089, 3135], [3877, 3078], [3071,3036], [3135,3137], [3158,3020]])
    assert.equal(equip(col, [1,2], ids, items), null);
  const bot = {...col, role:'bot', quest:true};
  assert.equal(equip(bot,[1],[3020],items),null);
  assert.equal(equip(bot,[6],[3135],items),null);
  assert.deepEqual(equip(bot,[1,6],[3020,3135],items),[3089,3135,0,0,0,0,3020]);
  assert.equal(col.items[1],0);
});

test('optimizer resolves tied scores by price then generation order across workers', () => {
  const a = [{score:3,gold:100,order:4},{score:3,gold:100,order:1},{score:3,gold:90,order:2},{score:4,gold:200,order:3}];
  assert.deepEqual(a.sort(compare).map(x=>x.order),[3,2,1,4]);
});

test('Senna: fixed Black Cleaver rejects three Last Whisper options exactly once per candidate', () => {
  const bot = { ...col, items: [3087,3071,0,0,0,0,3009], quest:true, role:'bot' };
  const pool = new Set([3031,3036,3095,3302,6694,3124,3032,6692,3085,2523,3142,6672,3153,3046,3042,3072,3094,3091,6676]);
  const slots = [2,3,4,5];
  const plan = searchPlan(bot,slots,pool,{h0:new Set([5008,5005])});
  const reasons: string[] = [];
  let valid = 0;
  for (const candidate of plan.candidates()) {
    if (equip(bot,slots,candidate.ids,items,(why:string)=>{ reasons.push(why); })) valid++;
  }
  assert.equal(plan.total,7752);
  assert.equal(valid,3640);
  assert.equal(reasons.length,4112);
  assert.equal(new Set(reasons).size,3);
  assert.ok(reasons.every(r=>r.startsWith('Black Cleaver + ') && r.endsWith('(LastWhisper)')));
});

test('result filters intersect stat ranges, gold cap and required or excluded items', () => {
  const r = {patch:{items:[3087,3071,3032]}, stats:[100,50], gold:9000};
  const bounds = [{key:0,min:100,max:Infinity},{key:1,min:50,max:60},{key:'gold',min:0,max:9000}];
  assert.ok(matchesBuild(r,bounds,[3087,3032],[3036]));
  assert.ok(!matchesBuild(r,bounds,[3087,3036],[]));
  assert.ok(!matchesBuild(r,bounds,[],[3032]));
  assert.ok(!matchesBuild({...r,gold:9001},bounds,[],[]));
  assert.ok(!matchesBuild({...r,stats:[99,50]},bounds,[],[]));
  assert.ok(!matchesBuild({...r,stats:[100,61]},bounds,[],[]));
});

test('damage goal: a build that kills ranks above one that does not, and kills are ordered by DPS up to the kill', () => {
  const kill = (order: number, score: number, ttk: number) => ({ order, score, ttk, dps: score / ttk, gold: 6000 });
  const rows = [
    kill(1, 1915, 3.56), // slower kill: more damage counted up to it
    kill(2, 1888, 2.37),
    { order: 3, score: 2400, dps: 900, gold: 6000 }, // more damage and DPS, no kill
    kill(4, 1536, 2.06), // a little sooner than 5, with far less to spare
    kill(5, 1710, 2.16),
  ];
  assert.deepEqual(rows.sort(compare).map((r) => r.order), [2, 5, 4, 1, 3]);
  // without kills nothing changes: score, then price, then order
  assert.deepEqual([{ order: 1, score: 3, gold: 9 }, { order: 2, score: 4, gold: 9 }].sort(compare).map((r) => r.order), [2, 1]);
});

test('Sylas on a target that dies mid-rotation: the faster AP kill outranks the slower AD kill with more damage counted', () => {
  // Doran's Ring + two items; the long rotation keeps attacking after the abilities.
  const sc = (items: number[]) => ({ name: 'kill', champion: 'Sylas', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: [1056, ...items],
    target: { hp: 1700, armor: 50, mr: 50 }, crit: 'expected' as const, autoActives: true, primaryOnly: true,
    timeline: ['E', 'E', 'AA', 'W', 'AA', 'Q', 'AA', 'AA', 'AA', 'AA', 'AA'].map((x) => ({ do: x })) });
  const row = (items: number[], order: number) => {
    const r = runScenario(sc(items), deps);
    return { order, score: r.totalDamage, dps: r.dps, ttk: timeToKill(r), gold: 0 };
  };
  const ap = row([3089, 4645], 1), ad = row([3031, 3508], 2); // Rabadon + Shadowflame, Infinity Edge + Essence Reaver
  assert.ok(ap.ttk !== undefined && ad.ttk !== undefined, 'both kill');
  assert.ok(ap.ttk! < ad.ttk! - 0.5, `AP kills clearly sooner: ${ap.ttk} vs ${ad.ttk}`);
  assert.ok(ad.score > ap.score, 'the slower kill has more damage counted up to it');
  assert.deepEqual([ad, ap].sort(compare).map((r) => r.order), [1, 2]);
  // a target that survives has no time to kill
  assert.equal(timeToKill(runScenario({ ...sc([3089, 4645]), target: { hp: 9000, armor: 50, mr: 50 } }, deps)), undefined);
});

test('Immolate and the Elder burn do not keep each other burning after a burst', () => {
  const run = (items: number[], misc: string[]) => runScenario({ name: 'burn', champion: 'Sylas', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items, misc, minute: 30,
    target: { hp: 20000, armor: 50, mr: 50 }, crit: 'never' as const, timeline: ['E', 'E', 'AA', 'W', 'AA', 'Q', 'AA'].map((x) => ({ do: x })) }, deps);
  const sunfire = run([3068], []), elder = run([], ['misc:elder']), both = run([3068], ['misc:elder']);
  const ticks = (r: ReturnType<typeof run>, key: string) => r.countedDamages.filter((d) => d.key === key && d.tags.includes('Periodic'));
  assert.equal(both.killedAt, null);
  // Immolate burns as long as alone: 3 s after the last hit of the rotation
  assert.equal(ticks(both, 'item:3068').length, ticks(sunfire, 'item:3068').length);
  // its ticks still refresh the Elder burn, which ends 2.25 s after the last of them
  assert.ok(ticks(both, 'misc:elder').length > ticks(elder, 'misc:elder').length);
  assert.ok(both.duration < sunfire.duration + 2.25 + 1e-6, 'the fight ends: ' + both.duration);
});

import { paths, presets, profile, presetResolver, stageFor } from '../src/target-presets.ts';
import { overallScore, presetScore, rankingStats, finalists, targetVariants, variedScore } from '../web/search.js';
import roster from '../../data/normalized/pbe/champions.json' with {type:'json'};

test('nine presets average three profiles each, preserving bonus stats and scaling per candidate', () => {
  const resolve = presetResolver(roster,data);
  assert.equal(Object.keys(presets).length,9);
  assert.equal(stageFor([1055,1001,1038,2138,3006,0],items),1);
  assert.equal(stageFor([...paths.Kaisa,3031],items),6);
  for (const [key,names] of Object.entries(presets)) {
    assert.equal(names.length,3);
    for (const name of names) assert.equal(stageFor(paths[name],items),6);
    for (const level of [1,6,11,16,18]) for (let stage=0; stage<=6; stage++) {
      const t=resolve(key,level,paths.Kaisa.slice(0,stage));
      assert.ok(Object.values(t).every(v=>Number.isFinite(v)&&v>=0));
      assert.ok(t.bonusHp<t.hp);
      assert.equal(t.hp,names.reduce((sum,n)=>sum+profile(n,level,stage,roster,data).hp,0)/3);
    }
    const candidate=equip({items:[6672,0,0,0,0,0],level:18,champion:'Kaisa'},[0,1,2,3,4,5],paths.Kaisa,items);
    assert.ok(resolve(key,18,candidate).hp>=resolve(key,18,[6672]).hp);
    assert.equal(resolve(key,18,candidate),resolve(key,18,paths.Darius));
  }
});

test('defensive casts and magic-only shields', () => {
  const p=(n:string,l=18,s=6)=>profile(n,l,s,roster,data);
  assert.ok(p('Nasus',6,0).bonusMr>=40);
  assert.ok(p('Renekton',16,0).bonusHp>=700);
  for(const [level,ratio] of [[6,.10],[7,.15],[13,.20]]) {
    const camille=p('Camille',level,0);
    assert.equal(camille.shield,camille.hp*ratio);
  }
  assert.equal(p('Swain',18,0).bonusHp,90+180+51*15);
  assert.ok(p('Sion').bonusHp>3000);
  for(const name of ['Sion','Malphite','Skarner','Mordekaiser','Viktor','Camille','Ryze','Nautilus','Lulu','Nami','Karma','Kaisa'])
    assert.ok(p(name).shield>0,name);
  const sc={...graves, timeline:[{do:'AA'}], marginal:false,target:{...graves.target,magicShield:1000}};
  const aa=runScenario(sc,deps);
  assert.ok(aa.targetHp.left<3000);
  const w=runScenario({...sc,timeline:[{do:'W'}]},deps);
  assert.ok(w.totalDamage>0);
  assert.equal(w.targetHp.left,3000);
});

test('overall ranking is independent of each preset scale and rewards kills',()=>{
  const best=overallScore([100,1000]);
  assert.ok(Math.abs(overallScore([90,900])/best-.9)<1e-8);
  assert.ok(overallScore([90,900])>overallScore([100,700]));
  const t={hp:1000,shield:100};
  assert.ok(presetScore({ttk:1,dps:1100},'damage',t)>presetScore({damage:1099},'damage',t));
});


test('ranking subtracts only primary HP overkill and preserves damage to shields',()=>{
  const r=runScenario({...graves, target:{hp:10,armor:0,mr:0,shield:20},timeline:[{do:'AA'}],marginal:false},deps);
  assert.ok(r.totalDamage>30);
  const stats=rankingStats(r);
  assert.ok(Math.abs(stats.damage-30)<1e-8);
  assert.ok(Math.abs(stats.dps-30/r.duration)<1e-8);
  assert.deepEqual(rankingStats({totalDamage:80,duration:2,targets:[{damage:120,max:100}]}),{damage:60,dps:30});
});

test('each preset has a stable central target and 20 weighted variations at every stage',()=>{
  const resolve=presetResolver(roster,data);
  for(const key of Object.keys(presets)) for(const stage of [0,2,6]){
    const level=stage===0?1:18;
    const t=resolve(key,level,paths.Kaisa.slice(0,stage));
    const rolls=targetVariants(t,level,stage);
    assert.deepEqual(rolls[0].target,t);
    assert.equal(new Set(rolls.map(v=>JSON.stringify(v.target))).size,21);
    for(const {target:v,weight} of rolls){
      assert.ok(v.hp>v.bonusHp && v.armor>0 && v.mr>0);
      assert.ok(v.bonusArmor>=0 && v.bonusHp>=0 && v.bonusMr>=0);
      assert.ok(weight>0 && weight<=rolls[0].weight);
    }
    const score=variedScore(rolls,v=>v.hp===t.hp?100:64);
    assert.ok(Math.abs(score-80)<1e-8);
  }
});

test('screening keeps specialists across batches and deduplicates finalists',()=>{
  const rows=[[100,100],[120,1],[1,110],[90,90],[1,120]].map((values,order)=>({order,values,score:overallScore(values),gold:0}));
  const cut=finalists(rows,1,1);
  assert.deepEqual(cut.map(r=>r.order),[0,1,4]);
  assert.deepEqual(finalists([...finalists(rows.slice(0,4),1,1),rows[4]],1,1),cut);
  assert.equal(finalists(rows.slice(0,2),1,1).length,2);
});
