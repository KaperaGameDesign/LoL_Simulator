import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, equip, matchesBuild, poolInputs, searchPlan } from '../web/search.js';
import { loadGameData } from '../src/load-node.ts';

const { items } = loadGameData();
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
