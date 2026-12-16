// Kit-specific mechanics of Fiora, Kassadin, LeBlanc, Lissandra, Malzahar, Locke and Mel. These are model tests:
// mechanics/champions/<Alias>.md lists the sources and verification/CHAMPION_TESTS.md the open questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { clawAt, clawTime } from '../src/combat/kits/Lissandra.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
interface Options { level?: number; items?: number[]; state?: Record<string, number>; ranks?: Record<string, number>; targets?: object[]; movement?: string }
function make(alias: string, distance = 100, o: Options = {}) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level: o.level ?? 11, ranks: o.ranks ?? { Q: 5, W: 3, E: 3, R: 2 }, items: o.items ?? [],
    state: o.state ? { ['champion:' + alias]: o.state } : undefined }, KITS[alias],
    o.targets ?? [{ hp: 30000 }, { hp: 25000 }], { movement: (o.movement ?? 'approach') as 'approach', distance, crit: 'never' });
  installProcs(s);
  return s;
}
function play(s: Sim, ...steps: (string | Action)[]) {
  runTimeline(s, steps.map(x => typeof x === 'string' ? { do: x } : x));
  s.finish();
  return s;
}
const labelled = (s: Sim, label: string) => s.damages.filter(d => d.label === label);
const near = (x: number, y: number, eps = 1e-5) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);
/** Reads a value at a time inside the fight. runTimeline also runs the expiries that follow the last action. */
function probe<T>(s: Sim, t: number, read: () => T) {
  const box: { value?: T } = {};
  s.at(t, () => { box.value = read(); });
  return box;
}
const times = (s: Sim, label: string) => labelled(s, label).map(d => Math.round(d.t * 1000) / 1000);

// ------------------------------------------------------------------ Fiora

test('Fiora: a Vital is exposed at the start and the next one takes 1.75 s', () => {
  const s = play(make('Fiora'), 'AA', 'AA', { wait: 2 }, 'AA');
  const vitals = labelled(s, 'Vital');
  assert.equal(vitals.length, 2);
  near(vitals[0].raw, s.calc('P', 'PassiveDamageTotal') * 30000);
  assert.equal(vitals[0].type, 'true');
  assert.ok(vitals[1].t - vitals[0].t >= 1.75);
  assert.equal(s.heals.filter(h => h.label === "Duelist's Dance").length, 2);
  assert.equal(labelled(play(make('Fiora'), { do: 'AA', vital: false }), 'Vital').length, 0);
});

test('Fiora: Lunge applies on-hit effects and returns half of its cooldown on a hit', () => {
  const s = make('Fiora', 400, { items: [3153] });
  const left = probe(s, 1, () => s.cooldownUntil.Q);
  play(s, 'Q');
  const [q] = labelled(s, 'Lunge');
  near(q.t, 300 / 1100);
  near(left.value!, s.cooldownOf('Q') / 2);
  assert.ok(s.damages.some(d => d.key === 'item:3153'), 'Blade of the Ruined King procs on Lunge');
  assert.equal(labelled(s, 'Vital').length, 1);
});

test('Fiora: Bladework resets the attack timer, its first attack never crits and the second always does', () => {
  const s = make('Fiora');
  const during = probe(s, 0.6, () => s.stat('attackSpeed'));
  const cd = probe(s, 2.9, () => s.cooldownUntil.E);
  play(s, 'AA', 'E', 'AA', 'AA', 'AA');
  const ad = s.stat('ad');
  const [first] = labelled(s, 'AA (Bladework)');
  const [second] = labelled(s, 'AA (Bladework crit)');
  near(first.raw, ad);
  near(second.raw, ad * s.dv('E', 'AttackTwoPercentTAD'));
  assert.equal(labelled(s, 'AA').length, 2);
  // The second attack starts right after the first one's windup thanks to the reset.
  assert.ok(first.t < 0.6, 'attack timer reset');
  assert.ok(during.value! > make('Fiora').stat('attackSpeed') * 1.5);
  // The cooldown runs from the launch of the second Bladework attack.
  near(cd.value!, second.t + s.cooldownOf('E'));
});

test('Fiora: four Vitals of Grand Challenge heal her, the first one 0.5 s after the cast', () => {
  const s = play(make('Fiora'), 'R', 'AA', 'AA', 'AA', 'AA', 'AA');
  const duel = labelled(s, 'Vital (Grand Challenge)');
  assert.equal(duel.length, 4);
  assert.ok(duel[0].t >= 0.5);
  assert.ok(s.heals.some(h => h.label === 'Grand Challenge'));
  // No ordinary Vital while the duel lasts, and none sooner than 1.75 s after it.
  assert.equal(labelled(s, 'Vital').filter(v => v.t < duel[3].t + 1.75).length, 0);
});

// ------------------------------------------------------------------ Kassadin

test('Kassadin: Nether Blade adds on-hit damage, the empowered attack replaces it and restores missing mana', () => {
  const s = make('Kassadin');
  s.mana = 100;
  const before = probe(s, 0.01, () => s.mana);
  play(s, 'W', 'AA', 'AA');
  const [active] = labelled(s, 'Nether Blade');
  near(active.raw, s.calc('W', 'ActiveDamage'));
  const passive = labelled(s, 'Nether Blade · passive');
  assert.equal(passive.length, 1);
  near(passive[0].raw, s.calc('W', 'OnHitDamage'));
  assert.ok(passive[0].t > active.t);
  const missing = s.stat('mana') - before.value!;
  assert.ok(s.mana >= before.value! + missing * s.dv('W', 'ChampionMissingManaRatio') / 100 - 1e-6);
});

test('Kassadin: each Q, W or R cast takes 0.75 s off Force Pulse', () => {
  const s = make('Kassadin', 500);
  const cd = probe(s, 3, () => s.cooldownUntil.E);
  play(s, 'E', 'Q', 'W', 'R');
  near(cd.value!, 0.25 + s.cooldownOf('E') - 3 * 0.75);
});

test('Kassadin: Riftwalk stacks add damage and double the mana cost', () => {
  const s = play(make('Kassadin', 500), 'R', 'R', 'R');
  const hits = s.damages.filter(d => d.slot === 'R').map(d => d.raw);
  const base = s.calc('R', 'BaseDamage');
  const bonus = s.calc('R', 'BonusDamage');
  assert.equal(hits.length, 3);
  hits.forEach((raw, i) => near(raw, base + bonus * i));
  assert.equal(s.manaSpent, 40 + 80 + 160);
  const pre = play(make('Kassadin', 500, { state: { riftwalk: 4 } }), 'R');
  near(pre.damages[0].raw, base + bonus * 4);
  assert.equal(pre.manaSpent, 640);
});

// ------------------------------------------------------------------ LeBlanc

test('LeBlanc: the next damaging ability detonates the Sigil', () => {
  assert.equal(play(make('Leblanc', 500), 'Q').damages.length, 1);
  const s = play(make('Leblanc', 500), 'Q', 'W');
  const [mark] = labelled(s, 'Sigil of Malice · mark');
  near(mark.raw, s.calc('Q', 'MarkDamage'));
  near(mark.t, labelled(s, 'Distortion')[0].t);
  assert.equal(s.damages.length, 3);
  // The mark lasts 3.5 s.
  assert.equal(play(make('Leblanc', 500), 'Q', { wait: 4 }, 'W').damages.length, 2);
});

test('LeBlanc: Mimic repeats the most recent basic ability and both Sigils detonate each other', () => {
  const s = play(make('Leblanc', 500), 'Q', 'R', 'W');
  near(labelled(s, 'Mimic: Sigil of Malice')[0].raw, s.calc('R', 'RQ1Damage'));
  near(labelled(s, 'Sigil of Malice · mark')[0].t, labelled(s, 'Mimic: Sigil of Malice')[0].t);
  const [big] = labelled(s, 'Mimic: Sigil of Malice · mark');
  near(big.raw, s.calc('R', 'RQ2Damage'));
  near(big.t, labelled(s, 'Distortion')[0].t);
  assert.equal(s.manaSpent, s.manaCost('Q') + s.manaCost('W'));
  const w = play(make('Leblanc', 500), 'W', 'R');
  near(labelled(w, 'Mimic: Distortion')[0].raw, w.calc('R', 'RWDamage'));
  const forced = play(make('Leblanc', 500), 'W', { do: 'R', spell: 'E' });
  near(labelled(forced, 'Mimic: Ethereal Chains · root')[0].raw, forced.calc('R', 'RE2Damage'));
});

test('LeBlanc: Ethereal Chains roots 1.5 s after the hit unless the tether breaks', () => {
  const s = play(make('Leblanc', 700), 'E');
  const [hit] = labelled(s, 'Ethereal Chains');
  const [root] = labelled(s, 'Ethereal Chains · root');
  near(hit.t, 0.25 + 700 / 1750);
  near(root.t - hit.t, 1.5);
  near(root.raw, s.calc('E', 'DelayedDamage'));
  assert.equal(play(make('Leblanc', 700), { do: 'E', tether: false }).damages.length, 1);
});

test('LeBlanc: the delayed Chains hit detonates a Sigil thrown after it, and the Mimic Sigil stays for the next ability', () => {
  const s = play(make('Leblanc', 500), 'E', 'Q');
  const [mark] = labelled(s, 'Sigil of Malice · mark');
  near(mark.t, labelled(s, 'Ethereal Chains · root')[0].t);
  // Q then R: the Mimic Sigil detonates the first mark and its own stays for the next hit.
  const qr = play(make('Leblanc', 500), 'Q', 'R', 'E');
  assert.equal(labelled(qr, 'Sigil of Malice · mark').length, 1);
  const [big] = labelled(qr, 'Mimic: Sigil of Malice · mark');
  near(big.t, labelled(qr, 'Ethereal Chains')[0].t);
});

test('LeBlanc: Distortion lands on the target and the return blinks back', () => {
  const s = make('Leblanc', 500, { movement: 'stand' });
  const after = probe(s, 0.4, () => s.distance);
  play(s, 'W', 'return');
  near(labelled(s, 'Distortion')[0].t, 500 / 1450);
  near(after.value!, 0);
  near(s.distance, 500);
  assert.match(play(make('Leblanc', 500), 'return').warnings.join(' '), /no Distortion pad/);
});

// ------------------------------------------------------------------ Lissandra

test('Lissandra: the claw slows from 1200 to 640 speed and stops at 1025 units', () => {
  near(clawAt(clawTime(600)), 600, 1e-6);
  near(clawAt(5), 1025);
  assert.ok(clawTime(1025) > 1025 / 1200 && clawTime(1025) < 1.25);
  const s = play(make('Lissandra', 600, { movement: 'stand' }), 'E');
  near(labelled(s, 'Glacial Path')[0].t, 0.25 + clawTime(600));
});

test('Lissandra: the recast blinks to the claw, costs nothing and keeps the cooldown of the first cast', () => {
  const s = make('Lissandra', 600, { movement: 'stand' });
  const stage = probe(s, 0.5, () => [s.nextStage.E, s.cooldownUntil.E]);
  play(s, 'E', 'E');
  assert.equal(stage.value![0], 2);
  near(stage.value![1], 0.75);
  near(s.distance, Math.abs(600 - clawAt(0.5)));
  assert.equal(s.manaSpent, s.manaCost('E'));
  near(s.cooldownUntil.E, 0.25 + s.cooldownOf('E'));
  // Without the recast the window closes and the cooldown is the same.
  const lone = play(make('Lissandra', 600, { movement: 'stand' }), 'E');
  assert.equal(lone.nextStage.E, 1);
  near(lone.cooldownUntil.E, 0.25 + lone.cooldownOf('E'));
});

test('Lissandra: Frozen Tomb stuns an enemy for 1.5 s or heals Lissandra in stasis', () => {
  const s = play(make('Lissandra', 400), 'R', 'W', 'Q');
  const [tomb] = labelled(s, 'Frozen Tomb');
  near(tomb.t, 0.375);
  near(tomb.raw, s.calc('R', 'CalculatedDamage'));
  assert.ok(s.targets[0].cc.some(c => c.type === 'stun' && Math.abs(c.until - c.t - 1.5) < 1e-6));
  const self = make('Lissandra', 200);
  self.hp = self.stat('hp') / 2;
  play(self, { do: 'R', on: 'self' }, 'Q');
  near(labelled(self, 'Frozen Tomb')[0].t, 0);
  const healed = self.heals.filter(h => h.label === 'Frozen Tomb').reduce((sum, h) => sum + h.final, 0);
  near(healed, self.calc('R', 'HealAmount') * 1.5, 1);
  assert.ok(labelled(self, 'Ice Shard')[0].t >= 2.5 + 0.25, 'stasis blocks actions for 2.5 s');
});

// ------------------------------------------------------------------ Malzahar

test('Malzahar: Malefic Visions deals its damage in 16 ticks and Call of the Void restarts it', () => {
  const s = play(make('Malzahar', 500, { ranks: { Q: 5, E: 3 } }), 'E');
  const ticks = labelled(s, 'Malefic Visions');
  assert.equal(ticks.length, 16);
  near(ticks.reduce((sum, d) => sum + d.raw, 0), s.calc('E', 'TotalDamage'));
  near(ticks[0].t, 0.5);
  near(ticks[15].t, 4.25);
  const again = play(make('Malzahar', 500, { ranks: { Q: 5, E: 3 } }), 'E', { wait: 2 }, 'Q');
  const [q] = labelled(again, 'Call of the Void');
  near(labelled(again, 'Malefic Visions').at(-1)!.t, q.t + 4, 0.25);
  assert.ok(labelled(again, 'Malefic Visions').length > 16);
});

test('Malzahar: Void Swarm summons one Voidling plus one per stack, on the measured times (🎮 MZ1)', () => {
  const s = play(make('Malzahar', 300), 'W');
  for (const i of [1, 2, 3]) near(times(s, 'Voidling ' + i)[0], 0.07 + 0.5 * i + 1.07, 2e-3);
  const one = labelled(s, 'Voidling 1');
  near(one[0].raw, s.calc('W', 'VoidlingBonusDamageTooltip'));
  near(one[1].t - one[0].t, 0.52);
  near(labelled(s, 'Voidling 2')[1].t - labelled(s, 'Voidling 2')[0].t, one[2].t - one[1].t);
  near(one[2].t - one[1].t, 1 / (0.665 * (1 + 0.02 * 10 * (0.7025 + 0.0175 * 10))));
  assert.ok(one.at(-1)!.t <= 0.57 + s.dv('W', 'VoidlingDuration') + 1e-6);
  assert.equal(new Set(play(make('Malzahar', 300, { state: { swarm: 0 } }), 'W').damages.map(d => d.label)).size, 1);
  // Other casts store Voidlings again.
  assert.equal(new Set(play(make('Malzahar', 300, { state: { swarm: 0 } }), 'E', 'W').damages.filter(d => d.slot === 'W').map(d => d.label)).size, 2);
});

test('Malzahar: Nether Grasp ticks ten times over 2.5 s and the Null Zone every 0.5 s', () => {
  const s = play(make('Malzahar', 500), 'R');
  const beam = labelled(s, 'Nether Grasp');
  assert.equal(beam.length, 10);
  near(beam.reduce((sum, d) => sum + d.raw, 0), s.calc('R', 'TotalDamageTooltip'));
  assert.deepEqual(times(s, 'Null Zone'), [0.5, 1, 1.5, 2, 2.5, 3]);
  near(labelled(s, 'Null Zone')[0].raw, 30000 * (3 + 0.005 * s.stat('ap')) / 100 * 0.5);
  const cut = play(make('Malzahar', 500), { do: 'R', channel: 1, zone: 5 }, 'Q');
  assert.equal(labelled(cut, 'Nether Grasp').length, 4);
  assert.equal(labelled(cut, 'Null Zone').length, 10);
  near(labelled(cut, 'Call of the Void')[0].t, 1 + 0.25 + 0.4);
});

// ------------------------------------------------------------------ Locke

test('Locke: Silver Stake doubles with missing health', () => {
  const full = play(make('Locke'), 'AA');
  near(labelled(full, 'Silver Stake')[0].raw, full.calc('P', 'MinOnHitDamage'));
  const s = make('Locke');
  s.targets[0].damageTaken = 15000;
  play(s, 'AA');
  near(labelled(s, 'Silver Stake')[0].raw, (s.calc('P', 'MinOnHitDamage') + s.calc('P', 'MaxOnHitDamage')) / 2, 0.5);
});

test('Locke: three nails for one mana cost, then an attack pulls them out for 40% more', () => {
  const s = make('Locke', 300);
  const cd = probe(s, 1.3, () => s.cooldownUntil.Q);
  play(s, 'Q', 'Q', 'Q', 'AA');
  assert.deepEqual([1, 2, 3].map(n => labelled(s, 'Ritual Nails ' + n).length), [1, 1, 1]);
  near(labelled(s, 'Ritual Nails 2')[0].t - labelled(s, 'Ritual Nails 1')[0].t, 0.5);
  assert.equal(s.manaSpent, s.manaCost('Q'));
  const [pull] = labelled(s, 'Soul Nails (3)');
  near(pull.raw, s.calc('Q', 'NailDamage') * 3 * 1.4);
  // The cooldown starts in full when the third nail is thrown.
  near(cd.value!, 1.25 + s.cooldownOf('Q'));
  assert.equal(labelled(play(make('Locke', 300), 'Q', 'AA'), 'Soul Nails (1)').length, 1);
});

test('Locke: unused nails shorten the cooldown and return mana when the 4 s end', () => {
  const s = make('Locke', 300, { level: 18 });
  const cd = probe(s, 4.5, () => [s.cooldownUntil.Q, s.nextStage.Q]);
  play(s, 'Q', { wait: 5 });
  const refund = s.calc('Q', 'AmmoCooldownReset') * 2;
  near(refund, 0.8);
  near(cd.value![0], 4 + s.cooldownOf('Q') * (1 - refund));
  assert.equal(cd.value![1], 1);
});

test('Locke: Ashen Pursuit blinks, the next attack command dashes with on-hit effects and pulls the nails', () => {
  const s = play(make('Locke', 400), 'E', 'Q', 'AA', 'AA');
  const [blink] = labelled(s, 'Ashen Pursuit · blink');
  const [dash] = labelled(s, 'Ashen Pursuit · dash');
  near(blink.raw, s.calc('E', 'OnHitDamage'));
  near(dash.raw, s.calc('E', 'DashDamage'));
  near(blink.t, 0.25);
  const q = s.spans.find(x => x.row === 'Q')!;
  // 🎮 LO2: at once from melee range, 0.229 s from the maximum range, and the attack follows 0.458 s after the start.
  near(dash.t, q.busyEnd);
  const far = play(make('Locke', 700, { movement: 'stand' }), { do: 'E', blink: false }, 'AA', 'AA');
  const [start, attack] = far.spans.filter(x => x.row === 'AA');
  near(labelled(far, 'Ashen Pursuit · dash')[0].t - start.start, 0.229);
  near(attack.start - start.start, 0.458);
  // The dash replaces one attack command, the next one is a normal attack.
  assert.deepEqual(s.spans.filter(x => x.row === 'AA').map(x => x.name.includes('dash')), [true, false]);
  assert.equal(labelled(s, 'Silver Stake').length, 2);
  assert.equal(labelled(s, 'Soul Nails (1)').length, 1);
  near(s.cooldownOf('E'), 10);
  near(s.cooldownUntil.E, 0.25 + 10);
  // As a gap closer: no blink damage, and the dash is lost when no attack follows in time.
  const gap = play(make('Locke', 700), { do: 'E', blink: false }, { wait: 4.5 }, 'AA');
  assert.equal(gap.damages.filter(d => d.label.startsWith('Ashen Pursuit')).length, 0);
  assert.deepEqual(gap.spans.filter(x => x.row === 'AA').map(x => x.name.includes('dash')), [false]);
});

test('Locke: Purgatory executes a marked champion below the threshold, higher with Sealed stacks', () => {
  const fight = (hp: number, sealed = 0) => {
    const s = make('Locke', 300, { targets: [{ hp: 10000 }], state: { sealed } });
    s.targets[0].damageTaken = 10000 - hp;
    return play(s, 'R', 'AA');
  };
  const spared = fight(5000);
  assert.equal(labelled(spared, 'Purgatory · execute').length, 0);
  near(labelled(spared, 'Purgatory')[0].t, 0.25 + 0.5 + 0.25);
  const hit = spared.damages[0].final;
  // 11% of 10000 at rank 2: just above it after the hit, no execute. Ten stacks add 5%.
  const edge = Math.ceil(hit + 1100 + 300);
  assert.equal(labelled(fight(edge), 'Purgatory · execute').length, 0);
  const sealed = fight(edge, 10);
  assert.equal(labelled(sealed, 'Purgatory · execute').length, 1);
  assert.equal(sealed.targets[0].damageTaken >= 10000, true);
});

test('Locke: Soul Ignition gives attack speed, costs health and returns it at the end', () => {
  const s = make('Locke');
  const during = probe(s, 2, () => [s.stat('attackSpeed'), s.hp]);
  play(s, 'W', { wait: 6 });
  assert.ok(during.value![0] > make('Locke').stat('attackSpeed') * 1.3);
  assert.ok(during.value![1] < s.stat('hp'));
  const [heal] = s.heals.filter(h => h.label === 'Soul Ignition');
  assert.ok(heal && heal.final > 0);
  near(heal.t, 5);
});

// ------------------------------------------------------------------ Mel

test('Mel: each cast stores three bolts for the next attack, up to nine', () => {
  const s = play(make('Mel', 500), 'W', 'AA', 'AA');
  const bolts = labelled(s, 'Searing Brilliance');
  assert.equal(bolts.length, 3);
  near(bolts[0].raw, s.calc('P', 'PassiveBonusMissileDamage'));
  // 🎮 ME2: the bolts of one attack land over about 0.32 s.
  near(bolts[2].t - bolts[0].t, 0.32);
  assert.equal(labelled(play(make('Mel', 500), 'W', 'E', 'Q', 'R', 'AA'), 'Searing Brilliance').length, 9);
  // The bolts expire after 5 s.
  assert.equal(labelled(play(make('Mel', 500), 'W', { wait: 5.5 }, 'AA'), 'Searing Brilliance').length, 0);
});

test('Mel: Radiant Barrage lands its explosions on the measured times, the first one for full damage', () => {
  const s = make('Mel', 600);
  const cd = probe(s, 3, () => s.cooldownUntil.Q);
  const stacks = probe(s, 3, () => s.counters.Overwhelm.at(-1)!.v);
  play(s, 'Q');
  const hits = labelled(s, 'Radiant Barrage');
  assert.equal(hits.length, 10);
  near(hits[0].raw, s.calc('Q', 'InitialDamage'));
  near(hits[1].raw, s.calc('Q', 'SubsequentDamage'));
  near(hits[0].t, 0.35 + 600 / 3200);
  near(hits[9].t - hits[0].t, 0.5);
  // 🎮 ME1: measured times at rank 1 (6 explosions) and rank 5.
  near(hits[5].t - hits[0].t, 0.299);
  const low = labelled(play(make('Mel', 600, { ranks: { Q: 1, W: 1, E: 1, R: 1 } }), 'Q', 'E'), 'Radiant Barrage');
  assert.deepEqual(low.map(x => +(x.t - low[0].t).toFixed(3)), [0, 0.097, 0.167, 0.299, 0.438, 0.569]);
  assert.equal(stacks.value, 10);
  near(cd.value!, 0.35 + s.cooldownOf('Q') - s.calc('Q', 'CDRefundChampHit'));
  assert.equal(labelled(play(make('Mel', 600), { do: 'Q', bolts: 4 }), 'Radiant Barrage').length, 4);
});

test('Mel: Golden Eclipse grows with Overwhelm stacks and deals nothing without them', () => {
  const empty = play(make('Mel', 600), 'R');
  assert.match(empty.warnings.join(' '), /Overwhelm/);
  assert.equal(empty.spans.length, 0);
  assert.equal(empty.manaSpent, 0);
  assert.equal(empty.cooldownUntil.R, undefined);
  const queued = play(make('Mel', 500), 'R', 'AA', 'R');
  assert.equal(queued.spans.length, 2);
  assert.equal(labelled(queued, 'Golden Eclipse (1 stacks)').length, 1);
  assert.ok(queued.spans[1].start < 1);
  const s = play(make('Mel', 600), 'Q', 'R');
  const [blast] = labelled(s, 'Golden Eclipse (10 stacks)');
  near(blast.raw, s.calc('R', 'UltFlatDamage') + s.calc('R', 'UltStackDamage') * 10);
});

test('Mel: a new stack detonates Overwhelm once the stored damage would kill', () => {
  const s = make('Mel', 500, { targets: [{ hp: 10000, mr: 100 }] });
  const stored = s.calc('R', 'PassiveFlatDamage') + s.calc('R', 'PassiveStackDamage');
  // Magic resistance halves it. Left with a little more than that, the orb brings it below and the field's stack detonates the first.
  s.targets[0].damageTaken = 10000 - stored / 2 - 50;
  play(s, { do: 'E', field: 0.125 });
  const [boom] = labelled(s, 'Overwhelm (1)');
  near(boom.raw, stored);
  assert.ok(s.targets[0].damageTaken >= 10000);
  const safe = make('Mel', 500, { targets: [{ hp: 10000, mr: 100 }] });
  play(safe, { do: 'E', field: 0.125 });
  assert.equal(safe.damages.filter(d => d.label.startsWith('Overwhelm')).length, 0);
});

test('Mel: Rebuttal shields and returns reflected projectiles 0.75 s later', () => {
  const s = play(make('Mel', 600), { do: 'W', reflected: 3 });
  const bolts = labelled(s, 'Rebuttal · bolt');
  assert.equal(bolts.length, 3);
  near(bolts[0].t, 0.75 + 600 / 3000);
  near(bolts[0].raw, s.calc('W', 'InitialDamage'));
  near(bolts[1].raw, s.calc('W', 'SubsequentDamage'));
  assert.ok(s.shields.some(x => x.label === 'Rebuttal'));
});
