// Shared checks for every playable kit. Champion-specific interactions belong in their own tests.
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { dataDir, loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { CC_TYPES, DAMAGE_TAGS } from '../src/effects.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { installProcs } from '../src/combat/procs.ts';
import { runScenario } from '../src/combat/scenario.ts';
import { Sim, runTimeline } from '../src/combat/sim.ts';

const data = loadGameData(), cards = loadEffectCards();
const deps = { data, cards, kits: KITS, loadChampion, loadBurst: loadBurstPresets };
// Standard caps before champion overrides.
const ranks = { Q: 5, W: 5, E: 5, R: 3 };

test('PBE: main spells survive normalization even when only recasts appear in mChildSpells', () => {
  for (const file of readdirSync(join(dataDir(), 'champions')).filter(f => f.endsWith('.json'))) {
    const alias = file.slice(0, -5);
    const champion = loadChampion(alias);
    for (const key of 'PQWER') {
      const entry = champion.spells[key];
      assert.ok(entry?.spells[entry.root], `${alias} ${key}: missing root ${entry?.root}`);
    }
  }
});

for (const [alias, kit] of Object.entries(KITS)) {
  const champion = loadChampion(alias);
  const presets = loadBurstPresets(alias);
  const actions = new Set(['AA', ...Object.keys(kit.actions)]);
  test(`${alias}: registry, PBE, hit declarations and UI agree`, () => {
    assert.equal(kit.alias, alias);
    assert.equal(champion.alias, alias);
    const resource = champion.stats.resource.type;
    // 11 is Yone's bar: it only shows Soul Unbound's time, abilities cost nothing.
    assert.ok(resource === 0 || resource === 1 || resource === null || (resource === 11 && alias === 'Yone'), `unsupported resource type ${resource}`);
    const extra = kit.ui?.extra?.map(x => x.id) ?? [];
    for (const id of kit.noAction ?? []) assert.ok(!actions.has(id), `${id} has an action`);
    for (const id of [...extra, ...(kit.priority ?? []), ...(kit.ui?.area ?? []), ...(kit.ui?.instant ?? []),
      ...Object.keys(kit.ui?.params ?? {}), ...Object.keys(kit.ui?.hints ?? {}), ...Object.keys(kit.rules ?? {})]) {
      assert.ok(actions.has(id), `unknown action ${id}`);
    }
    for (const id of actions) {
      assert.ok(id === 'AA' || Object.hasOwn(ranks, id) || extra.includes(id), `${id} is not exposed in the editor`);
    }
    for (const [id, hit] of Object.entries(kit.hits)) {
      const slot = id.split(':')[0];
      assert.ok(slot === 'P' || actions.has(slot), id);
      assert.ok(hit.basis?.trim(), `${id} needs a source`);
      assert.ok(['physical', 'magic', 'true', 'adaptive'].includes(hit.damageType), id);
      for (const tag of hit.tags ?? []) assert.ok(DAMAGE_TAGS.includes(tag), `${id}: ${tag}`);
      if (hit.cc) assert.ok(CC_TYPES.includes(hit.cc), id);
      for (const value of [hit.onHit, hit.procScale]) {
        if (value !== undefined) assert.ok(Number.isFinite(value) && value >= 0, id);
      }
    }
    assert.equal(new Set(presets.map(p => p.name)).size, presets.length, 'duplicate preset name');
  });

  test(`${alias}: default Sustained works from AA range`, () => {
    const priority = kit.priority;
    assert.ok(priority && priority.length, 'set a default priority in the kit');
    assert.ok(!priority.includes('AA') || priority.at(-1) === 'AA', 'unreachable priority after AA');
    assert.equal(new Set(priority).size, priority.length, 'duplicate priority entry');
    const result = runScenario({ name: alias, champion: alias, level: 18, ranks, movement: 'approach',
      target: { hp: 100000 }, priority, seconds: 10 }, deps);
    assert.deepEqual(result.warnings, []);
    assert.ok(Number.isFinite(result.totalDamage) && result.totalDamage > 0);
    assert.equal(result.spans[0].row, priority[0]);
    assert.ok(result.spans.every(s => priority.includes(s.row)), 'used a disabled action');
  });

  for (const [slot, usual] of Object.entries(ranks)) {
    const max = (kit.rankCap?.(slot, 18) ?? usual) + (kit.freeRanks?.[slot] ?? 0);
    test(`${alias} ${slot}: rank 0–${max}, mana and cooldown`, () => {
      if (kit.noAction?.includes(slot)) return void assert.equal(kit.actions[slot], undefined);
      assert.equal(typeof kit.actions[slot], 'function', `missing action ${slot}`);
      const ability = champion.spells[slot];
      const root = ability?.spells[ability.root];
      assert.ok(root, `missing PBE root ${ability?.root}`);
      assert.ok(Array.isArray(root.cost), 'missing PBE cost table (free spells use an empty array)');
      const cast = (rank: number, empty = false) => {
        const s = new Sim(data, cards, { champion, level: 18, ranks: { ...ranks, [slot]: rank },
          items: [3158] }, kit, { hp: 100000 }, { distance: 100, movement: 'stand', crit: 'never' });
        installProcs(s);
        if (kit.rules?.[slot]?.requiresSoldier) {
          kit.actions.W(s, { do: 'W' });
          s.runUntil(s.busyUntil);
          s.manaSpent = 0;
          s.log.length = 0;
        }
        const needs = kit.rules?.[slot]?.needs ?? [];
        for (const id of needs) kit.actions[id](s, { do: id });
        if (needs.length) {
          s.runUntil(s.busyUntil + 2);
          s.manaSpent = 0;
          s.log.length = 0;
          s.damages.length = 0;
        }
        if (empty) s.mana = s.energy = 0;
        // Inspect the initial timer independently of later on-hit refunds (e.g. Ezreal Q).
        const start = s.startCooldown.bind(s);
        const initial: Record<string, number> = {};
        s.startCooldown = (id, t, fraction) => {
          start(id, t, fraction);
          initial[id] ??= s.cooldownUntil[id];
        };
        runTimeline(s, [{ do: slot }]);
        s.finish();
        return { sim: s, initial: initial[slot] };
      };
      const skipped = (s: Sim, reason: RegExp) => {
        assert.match(s.warnings.join(' '), reason);
        assert.equal(s.manaSpent, 0);
        assert.equal(s.cooldownUntil[slot], undefined);
        assert.equal(s.damages.length, 0);
        assert.equal(s.log.some(e => e.kind === 'cast'), false);
      };
      skipped(cast(0).sim, /not learned/);
      for (let rank = 1; rank <= max; rank++) {
        const { sim: s, initial } = cast(rank);
        const label = `${alias} ${slot} rank ${rank}`;
        assert.deepEqual(s.warnings, [], label);
        const span = s.spans.find(span => span.row === slot);
        assert.ok(span && Number.isFinite(span.busyEnd), label + ' has no complete action span');
        const cost = kit.manaCost?.(s, slot) ?? (kit.rules?.[slot]?.costOnAttack || !root.cost.length ? 0 : root.cost[rank]);
        assert.equal(s.usesEnergy ? s.energySpent : s.manaSpent, cost, label);
        assert.ok(Number.isFinite(s.cooldownUntil[slot]) && s.cooldownUntil[slot] > 0, label);
        const haste = kit.rules?.[slot]?.fixedCooldown ? 0 : s.stat(slot === 'R' && !kit.rules?.[slot]?.basic ? 'ultimateAbilityHaste' : 'basicAbilityHaste');
        const cd = (kit.cooldownBase?.(s, slot, root.cooldown[rank]) ?? root.cooldown[rank]) * 100 / (100 + haste);
        assert.ok(initial >= span.start + cd - 1e-6 && initial <= span.busyEnd + cd + (kit.rules?.[slot]?.cooldownDelay ?? 0) + 1e-6,
          label + ' cooldown does not match the cast window and haste');
        assert.ok(s.damages.every(d => [d.raw, d.final, d.t].every(Number.isFinite)), label);
        if (kit.hits[slot]) assert.ok(s.damages.some(d => d.slot === slot), label + ' has no hit');
        if (cost > 0) skipped(cast(rank, true).sim, s.usesEnergy ? /not enough energy/ : /not enough mana/);
      }
    });
  }

  for (const preset of presets) test(`${alias}: Burst matches Custom · ${preset.name}`, () => {
    assert.ok(preset.name.trim() && preset.timeline.length);
    const base = { name: preset.name, champion: alias, level: 18, ranks, distance: 100, target: { hp: 100000 } };
    const burst = runScenario({ ...base, burst: preset.name }, deps);
    const custom = runScenario({ ...base, timeline: preset.timeline }, deps);
    assert.deepEqual(burst.warnings, []);
    assert.deepEqual(burst.damages, custom.damages);
    assert.deepEqual(burst.mana, custom.mana);
    assert.deepEqual(burst.spans, custom.spans);
  });
}

test('Xerath Mana Surge: the first basic attack restores twice the minion amount, then not for 16 s; optionally on cooldown at the start', () => {
  const xer = loadChampion('Xerath');
  const run = (state?: Record<string, boolean>) => {
    const s = new Sim(data, cards, { champion: xer, level: 1, ranks: { Q: 1 }, state: state ? { 'champion:Xerath': state } : undefined }, KITS.Xerath, [{ hp: 1e6 }], { distance: 500 });
    installProcs(s);
    s.mana = 100;
    runTimeline(s, [{ do: 'AA' }, { do: 'AA' }, { do: 'AA' }]);
    return s;
  };
  const ready = run(), used = run({ surgeUsed: true });
  assert.ok(Math.abs(ready.mana - used.mana - 60) < 1e-6, `level 1: 2 × 30 mana once (${ready.mana - used.mana})`);
});
