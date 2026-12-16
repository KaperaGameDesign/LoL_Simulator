import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from '../../verification/cases/combat/2026-12-13_runes_buffs.json' with { type: 'json' };
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { effectValues } from '../src/combat/display.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, emptyKit, runTimeline } from '../src/combat/sim.ts';

const { A57, A61, A62, A65 } = session.observations;
const data = loadGameData(), cards = loadEffectCards();

test('A57, A62: Titanborn increases base resists and deals adaptive damage on-hit', () => {
  for (const champion of [A57.champion, 'Ezreal']) {
    const melee = champion === A57.champion;
    const s = new Sim(data, cards, { champion: loadChampion(champion), level: A57.level, ranks: {},
      runes: [8466], items: melee ? [] : [3504], state: { 'rune:8466': { stacks: 7 } } },
      emptyKit(champion), { hp: 10000 }, { distance: 100 });
    installProcs(s);
    if (melee) {
      const { armor, mr } = s.build.stats;
      assert.deepEqual([armor.base, mr.base], A57.base);
      assert.deepEqual([armor.total, mr.total].map(Math.round), A57.full);
    }
    const values = effectValues(s).get('rune:8466')!;
    runTimeline(s, [{ do: 'AA' }, { do: 'AA' }]);
    const hits = s.damages.filter(d => d.key === 'rune:8466');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].type, melee ? 'physical' : 'magic');
    // PBE 8483856 changed damage and slow since the A62 measurement.
    assert.ok(Math.abs(s.target.cc[0].until - hits[0].t - 0.75) < 1e-6);
    if (melee) {
      assert.ok(Math.abs(hits[0].raw - s.stat('hp') * .04) < 1e-6);
    } else {
      assert.equal(hits[0].raw, A62.rangedDamage);
      assert.equal(Math.round(values.find(v => v.label === 'slow')!.min), 23);
      assert.equal(values.find(v => v.label === 'cooldown')!.min, A62.cooldown);
    }
  }
});

test('A61: Gunblade scales beyond 18 at fixed AP', () => {
  const damage = (level: number) => {
    const s = new Sim(data, cards, { champion: loadChampion('Ezreal'), level, quest: 'top', ranks: {},
      items: [A61.item], runes: [5008, 5008] }, emptyKit('Ezreal'), { hp: 10000 }, { distance: 100 });
    installProcs(s);
    runTimeline(s, [{ do: 'active', item: A61.item }]);
    return s.damages[0].raw;
  };
  for (const [level, value] of Object.entries(A61.damage)) assert.ok(Math.abs(damage(+level) - value) < 1);
  assert.ok(Math.abs(damage(19) - damage(18) - 78 / 17) < 1e-6);
});

test('A65: Guardian tooltip versus modeled shield, with and without Rapids', () => {
  for (const rapids of [false, true]) {
    const s = new Sim(data, cards, { champion: loadChampion(A65.champion), level: A65.level, ranks: {},
      items: A65.items, runes: [8465, ...A65.shards], state: { 'item:6616': { rapids } } },
      emptyKit(A65.champion), { hp: 10000 }, { distance: 100 });
    installProcs(s);
    s.takeDamage('true', 120);
    const shield = s.shields.find(x => x.key === 'rune:8465')!;
    if (!rapids) assert.equal(Math.round(shield.parts[0].value), A65.tooltip);
    // Test the calculation, not the HUD's aggregate damage blocked.
    assert.ok(Math.abs(shield.amount - (rapids ? 96.46 : 86.06)) < 1e-6);
  }
});
