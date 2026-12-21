// Smolder: Dragon Practice stacks add magic damage to every ability and upgrade Super Scorcher Breath at 25, 125
// and 225: a splash, bolts behind the target, and a burn with an execute.
// Sources, assumptions and open questions: mechanics/champions/Smolder.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp } from '../damage.ts';
import { attackTiming } from '../../stats.ts';

const card = 'champion:Smolder';
const basis = 'PBE Smolder and League Wiki Notes, mechanics/champions/Smolder.md';

interface State { stacks: number; burns: Map<Target, number>; flight?: { end: number; attackAt: number } }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { stacks: Math.max(0, Number(s.state[card]?.stacks ?? 0)), burns: new Map() });
  return states.get(s)!;
}
/** Damage grows with crit chance, as the PBE formulas have it: 1 + ratio × crit chance × (crit damage − 1). */
const critScale = (s: Sim, ratio: number) => 1 + ratio * Math.min(1, s.stat('critChance')) * (s.stat('critDamage') - 1);

/** 🎮 SM3: Q, W and R can be cast during Flap, Flap, Flap, and the cast ends the flight. */
function land(s: Sim, t: number) {
  const flight = state(s).flight;
  if (!flight || t >= flight.end - 1e-9) return;
  flight.end = t;
  s.nextAttackAt = Math.min(s.nextAttackAt, Math.max(t, flight.attackAt));
}

/** An ability that damaged a champion gives a stack. */
function practice(s: Sim, target: Target) {
  if (!target.champion) return;
  s.counter('Dragon Practice', ++state(s).stacks);
}

/** 225 stacks: true damage over 3 s as a share of maximum health. Each application burns on its own. */
function burn(s: Sim, target: Target) {
  const b = state(s);
  const length = s.dv('Q', 'Tier3_DotLength');
  const total = (0.00025 * (s.sheet.bonus.ad ?? 0) + s.dv('Q', 'Tier3_Burn_Stack_Mult') * b.stacks) * target.maxHp;
  b.burns.set(target, Math.max(b.burns.get(target) ?? 0, s.now + length));
  for (let i = 1; i <= length; i++) s.at(s.now + i, () => s.hit('Q:burn', 'Scorch', total / length, { target }));
}

export const Smolder: Kit = {
  alias: 'Smolder', priority: ['Q', 'W', 'R', 'E', 'AA'],
  hits: {
    Q: { damageType: 'physical', onHit: 1, onAttack: true, basis, note: 'Applies on-hit and on-attack effects. Grows with crit chance.' },
    'Q:practice': { damageType: 'magic', basis, note: 'Dragon Practice: 25% of the stacks, more with crit chance.' },
    'Q:splash': { damageType: 'physical', tags: ['AOE'], onHit: 1, basis, note: '25 stacks: the same damage to enemies around the target.' },
    'Q:burn': { damageType: 'true', tags: ['Proc', 'Periodic'], spell: false, basis, note: '225 stacks: a share of maximum health over 3 s.' },
    'Q:execute': { damageType: 'true', spell: false, basis, note: '225 stacks: a burning champion below 6.5% health is executed.' },
    W: { damageType: 'physical', tags: ['AOE'], cc: 'slow', basis },
    'W:explosion': { damageType: 'physical', tags: ['AOE'], basis, note: 'The glob explodes on champions.' },
    'W:practice': { damageType: 'magic', tags: ['AOE'], basis, note: 'Dragon Practice: 55% of the stacks.' },
    E: { damageType: 'physical', basis, note: '5 bolts, one more per 100 stacks.' },
    'E:practice': { damageType: 'magic', basis, note: 'Dragon Practice: 8% of the stacks a bolt, more with crit chance.' },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
  },
  // Sustained lets the flight finish: another ability would cut its bolts short.
  sustainedReady(s, slot) {
    const flight = state(s).flight;
    return flight && slot !== 'E' && flight.end > s.now ? flight.end : 0;
  },
  preview(slot, bonusAS) {
    if (slot === 'Q') return { range: 550, cast: 0.25 / (1 + bonusAS) };
    if (slot === 'W') return { range: 1500, cast: 0.35 };
    if (slot === 'E') return { range: 700, cast: 0 };
    if (slot === 'R') return { range: 4200, cast: 0.75 };
  },
  ui: {
    area: ['Q', 'W', 'R'], instant: ['E'],
    params: {
      R: [{ id: 'center', label: 'The target is in the centre (+50% damage, slow)', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'The cast takes one attack windup. Applies on-hit effects. Stacks add magic damage and, at 25 / 125 / 225, a splash, bolts behind the target and a burn.',
      W: 'On a champion the glob explodes for more damage plus 55% of the stacks.',
      E: 'Flies for 1.25 s: the first bolt leaves at once, the next every 0.25 s (5 bolts, one more per 100 stacks). Q, W or R end the flight early.',
      R: 'Mom arrives 1 s after the cast starts, from 600 units behind Smolder, and heals him on the way.',
    },
  },
  notModeled: ['The 125-stack bolts land behind the target and cannot hit it; other enemies there are already hit by the splash, so the bolts add nothing here. Flap, Flap, Flap blocks basic attacks for its 1.25 s (assumed). Life steal of the abilities and the mana refund on a kill are not modeled.'],
  start(s) { s.counter('Dragon Practice', state(s).stacks); },
  onEvent(s, ev) {
    if (ev.point !== 'damage' || !ev.target || !ev.target.champion) return;
    const b = state(s);
    const hp = currentHp(ev.target);
    if ((b.burns.get(ev.target) ?? 0) <= s.now - 1e-9 || hp <= 0) return;
    if (hp > s.dv('Q', 'Tier3_ExecuteThresholdStart') / 100 * ev.target.maxHp + 1e-9) return;
    b.burns.delete(ev.target);
    s.hit('Q:execute', 'Scorch · execute', hp + ev.target.shield, { target: ev.target });
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      const t = s.begin('Q Super Scorcher Breath', 'Q', s.stat('attackRange'));
      land(s, t);
      s.spendMana('Q');
      // 📖 wiki: the cast takes 100% of the attack windup.
      const release = s.busyUntil = t + attackTiming(s.champion, s.stat('attackSpeed')).windupTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        const target = s.target;
        s.at(release + d / s.spell('Q').missile.speed, () => {
          const stacks = b.stacks;
          const raw = s.calc('Q', 'TotalDamage');
          const bonus = s.dv('P', 'QDamagePerStack') * stacks * critScale(s, s.dv('P', 'QCritRatio'));
          const others = stacks >= s.dv('Q', 'StackTier1') ? s.targetsHit(a.targets).filter(x => x !== target) : [];
          s.hit('Q', 'Super Scorcher Breath', raw, { target, launchDistance: d });
          if (bonus) s.hit('Q:practice', 'Dragon Practice', bonus, { target });
          for (const other of others) {
            s.hit('Q:splash', 'Super Scorcher Breath · splash', raw, { target: other });
            if (bonus) s.hit('Q:practice', 'Dragon Practice', bonus, { target: other });
          }
          if (stacks >= s.dv('Q', 'StackTier3')) for (const x of [target, ...others]) burn(s, x);
          for (const x of [target, ...others]) practice(s, x);
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const b = state(s);
      const t = s.begin('W Achooo!', 'W', s.spell('W').castRange[s.rank('W')]);
      land(s, t);
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const d = s.distance;
        const target = s.target;
        s.at(release + d / 2000, () => {
          s.hit('W', 'Achooo!', s.calc('W', 'InitialDamage'), { target, cc: s.dv('W', 'SlowDuration'), launchDistance: d });
          if (!target.champion) return;
          const bonus = s.dv('P', 'WDamagePerStack') * b.stacks;
          for (const x of new Set([target, ...s.targetsHit(a.targets)])) {
            s.hit('W:explosion', 'Achooo! · explosion', s.calc('W', 'ExplosionDamage'), { target: x });
            if (bonus) s.hit('W:practice', 'Dragon Practice', bonus, { target: x });
            practice(s, x);
          }
        });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const b = state(s);
      const t = s.begin('E Flap, Flap, Flap', 'E', s.dv('E', 'Range'));
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      const length = s.dv('E', 'Duration');
      const flight = b.flight = { end: t + length, attackAt: s.nextAttackAt };
      // Assumed: no basic attacks in flight.
      s.nextAttackAt = Math.max(s.nextAttackAt, flight.end);
      const stacks = b.stacks;
      const bolts = Math.floor(s.dv('E', 'NumOfAttacksBase') + s.dv('E', 'NumAttackStackRatio') * stacks);
      const bonus = s.dv('P', 'EDamagePerStack') * stacks * critScale(s, 0.75);
      const target = s.target;
      // 🎮 SM1: the first bolt leaves with the cast, the next every 0.25 s (1.25 s shared by the bolts).
      for (let i = 0; i < bolts; i++) {
        s.at(t + i * length / bolts, () => {
          if (s.now >= flight.end - 1e-9) return;
          const d = s.distance;
          s.at(s.now + d / s.spell('E', 'SmolderEAttack').missile.speed, () => {
            s.hit('E', 'Flap, Flap, Flap', s.calc('E', 'DamagePerHit'), { target, launchDistance: d });
            if (bonus) s.hit('E:practice', 'Dragon Practice', bonus, { target });
            if (i === 0) practice(s, target);
          });
        });
      }
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R MMOOOMMMM!', 'R', s.spell('R').castRange[s.rank('R')]);
      land(s, t);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
      });
      // PBE, 🎮 SM2: Mom appears 1 s after the cast starts, 600 units behind Smolder, and flies at 1700 (measured
      // 1.04 s for a target 550 units behind him and 1.64 s for one 550 units ahead).
      const spawn = t + s.dv('R', 'MomSpawnDelay');
      const behind = s.dv('R', 'MomDistBehindOffset');
      const speed = s.spell('R', 'SmolderRMomMissile').missile.speed;
      const d = s.distance;
      s.at(spawn + behind / speed, () => s.heal(card, 'MMOOOMMMM!', s.calc('R', 'MomHealCalc')));
      s.at(spawn + (behind + d) / speed, () => {
        const center = a.center !== false;
        for (const target of s.targetsHit(a.targets)) {
          // Minions take half of the damage (MinionMod).
          const mod = (center ? s.dv('R', 'SweetspotPercentageIncrease') : 1) * (target.minion ? s.dv('R', 'MinionMod') : 1);
          s.hit('R', center ? 'MMOOOMMMM! · centre' : 'MMOOOMMMM!', s.calc('R', 'TotalDamage') * mod,
            { target, cc: center ? s.dv('R', 'SlowDuration') : 0 });
          practice(s, target);
        }
      });
    },
  },
};
