// Kai'Sa: Plasma stacks and their rupture, evolutions read from the build, measured Icathian Rain timings.
// Sources, measurements, assumptions and open questions: mechanics/champions/Kaisa.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp } from '../damage.ts';
import { growth } from '../../stats.ts';

const card = 'champion:Kaisa';
const basis = 'PBE Kaisa, League Wiki Notes and KS1, mechanics/champions/Kaisa.md';
/** 🎮 KS1: seconds from the cast to each missile's damage. */
const RAIN = [0.4, 0.56, 0.69, 0.86, 0.99, 1.16];
/** Kai'Sa's base attack speed and ratio. */
const BASE_AS = 0.644;
const RAIN_EVOLVED = [0.4, 0.5, 0.57, 0.63, 0.7, 0.8, 0.87, 0.93, 1, 1.1, 1.17, 1.23];
/** Default flight of Killer Instinct in units. */
const R_FLIGHT = 200;

interface State { plasma: Map<Target, { n: number; end: number }>; supercharge: number; evolved: Record<string, boolean> }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { plasma: new Map(), supercharge: 0, evolved: evolutions(s) });
  return states.get(s)!;
}

/** Living Weapon progress: item stats plus level growth. Runes, shards and adaptive force do not count (🎮 user reading at level 18). */
export function evolutionStats(s: Sim) {
  const item = (stat: string) => (s.input.items ?? []).reduce((sum, id) => sum + (s.data.items[String(id)]?.stats?.[stat] ?? 0), 0);
  const g = growth(Math.min(18, s.sheet.level));
  const stats = s.champion.stats;
  // Awe counts towards Q. Reuse the sheet conversion, including charged mana, without counting adaptive AD.
  const awe = s.build.parts.reduce((sum, p) => p.stat === 'ad' && p.mode === 'convert'
    && (p.source === 'item:3004' || p.source === 'item:3042') ? sum + p.value : sum, 0);
  return { ad: item('ad') + awe + stats.ad.perLevel * g, ap: item('ap'), attackSpeed: item('attackSpeed') * 100 + stats.attackSpeed.perLevelPercent * g };
}
export function evolutions(s: Sim) {
  const have = evolutionStats(s);
  // Thresholds do not change with rank, so they are read even for an unlearned ability.
  const need = (slot: string, key: string) => [s.spell(slot).dataValues[key]].flat()[1] ?? s.spell(slot).dataValues[key];
  return {
    Q: have.ad >= need('Q', 'ADThreshold') - 1e-6,
    W: have.ap >= need('W', 'APThreshold') - 1e-6,
    E: have.attackSpeed >= need('E', 'EvolutionAttackSpeedThreshold') - 1e-6,
  };
}

/** Stacks are applied one at a time. A rupture at five leaves the rest of the same application on the target. */
function plasma(s: Sim, target: Target, count: number) {
  const b = state(s);
  for (let i = 0; i < count; i++) {
    const mark = b.plasma.get(target);
    const before = mark && mark.end > s.now ? mark.n : 0;
    s.hit('P', 'Caustic Wounds', s.calc('P', 'PBaseDamage') + s.calc('P', 'PCurrentPerStackDamage') * before, { target });
    const n = before + 1;
    if (n > s.dv('P', 'PMaxStacks')) {
      b.plasma.delete(target);
      const raw = s.calc('P', 'PExecutePercentage') * (target.maxHp - currentHp(target));
      s.hit('P:rupture', 'Caustic Wounds · rupture', target.champion ? raw : Math.min(raw, s.dv('P', 'PDamageCap')), { target });
    } else b.plasma.set(target, { n, end: s.now + s.dv('P', 'PDuration') });
  }
  if (target !== s.target) return;
  const left = b.plasma.get(target);
  s.counter('Plasma', left?.n ?? 0);
  if (left) s.at(left.end, () => { if (b.plasma.get(target) === left) { b.plasma.delete(target); s.counter('Plasma', 0); } }, 'expiry');
}

export const Kaisa: Kit = {
  alias: 'Kaisa', priority: ['E', 'W', 'Q', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    'P:rupture': { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    Q: { damageType: 'physical', tags: ['AOE'], basis, note: 'Missiles after the first deal 25% damage to the same target.' },
    W: { damageType: 'magic', basis },
  },
  preview(slot, bonusAS, dv) {
    if (slot === 'Q') return { range: 600, cast: 0 };
    if (slot === 'W') return { range: 3000, cast: 0.4 };
    if (slot === 'E') return { range: 0, cast: Math.max(dv('MinimumChargeDuration'), dv('ChargeDurationSeconds') / (1 + bonusAS)) };
    if (slot === 'R') return { range: dv('RRange'), cast: R_FLIGHT / 3800 };
  },
  ui: {
    instant: ['Q'],
    params: {
      Q: [{ id: 'missiles', label: 'Missiles that hit the target', type: 'number', min: 1, max: 12, step: 1, hint: 'all (6, or 12 when evolved)' }],
      R: [{ id: 'flight', label: 'Dash distance', type: 'number', min: 0, max: 3000, step: 50, hint: '200' }],
    },
    hints: {
      Q: 'Evolves at 100 attack damage from items and levels: 12 missiles instead of 6. Kai\'Sa can attack while they fly.',
      W: 'Applies 2 Plasma stacks. Evolves at 100 ability power from items: 3 stacks and 75% of the cooldown back on a champion hit.',
      E: 'Kai\'Sa cannot attack while charging. The charge is shorter with attack speed. Then bonus attack speed for 4 s. Evolves at 100% attack speed from items and levels.',
      R: 'Needs a champion with Plasma. Resets the attack timer. The dash takes its distance at 3800 speed.',
    },
  },
  notModeled: ['Icathian Rain puts every missile on the primary target. Plasma from allied crowd control, Supercharge movement speed and stealth, and the shorter windup of Supercharge attacks are not modeled. Killer Instinct does not check for Plasma.'],
  start(s) {
    const b = state(s);
    const have = evolutionStats(s);
    const names: Record<string, string> = { Q: 'Icathian Rain', W: 'Void Seeker', E: 'Supercharge' };
    s.evolvedSlots = Object.keys(names).filter(slot => b.evolved[slot]);
    for (const slot of s.evolvedSlots) s.buff(card, names[slot] + ' evolved', true);
    s.note(`Living Weapon: ${have.ad.toFixed(1)} AD, ${have.ap.toFixed(0)} AP, ${have.attackSpeed.toFixed(1)}% attack speed from items and levels`);
  },
  onEvent(s, ev) {
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !ev.target) return;
    // Repeated on-hits (Dusk and Dawn, Rageblade) apply another stack.
    plasma(s, ev.target, 1);
    if (ev.attack !== undefined || !s.rank('E')) return;
    if (s.cooldownUntil.E > s.now) s.cooldownUntil.E = Math.max(s.now, s.cooldownUntil.E - s.dv('E', 'CDRefundPerAuto'));
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Icathian Rain', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      const evolved = state(s).evolved.Q;
      if (evolved) s.spans.at(-1)!.name = 'Q Icathian Rain (evolved)';
      s.spendMana('Q');
      s.startCooldown('Q', t);
      s.castDone('Q');
      const times = evolved ? RAIN_EVOLVED : RAIN;
      const n = Math.max(1, Math.min(times.length, Math.round(a.missiles ?? times.length)));
      const target = s.target;
      times.slice(0, n).forEach((at, i) => s.at(t + at, () => {
        // Only champions and monsters take less from the missiles after the first. A minion below 35% of its health takes double.
        const low = target.minion && currentHp(target) < s.dv('Q', 'MinionHPThreshold') * target.maxHp;
        const mod = target.minion ? (low ? s.dv('Q', 'MinionDamageMultiplier') : 1) : i ? s.dv('Q', 'ExtraHitReduction') : 1;
        s.hit('Q', 'Icathian Rain', s.calc('Q', 'TotalIndividualMissileDamage') * mod, { target });
      }));
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Void Seeker', 'W', s.spell('W').castRange[s.rank('W')]);
      const evolved = state(s).evolved.W;
      if (evolved) s.spans.at(-1)!.name = 'W Void Seeker (evolved)';
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const d = s.distance;
        s.at(release + d / s.spell('W').missile.speed, () => {
          const target = s.target;
          s.hit('W', 'Void Seeker', s.calc('W', 'TotalDamage'), { target, launchDistance: d });
          plasma(s, target, s.dv('W', evolved ? 'PassiveStacksToApply5' : 'PassiveStacksToApply4'));
          if (evolved && target.champion && s.cooldownUntil.W > s.now) {
            s.cooldownUntil.W = Math.max(s.now, s.cooldownUntil.W - s.cooldownOf('W') * s.dv('W', 'CDRefund') / 100);
          }
        });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const t = s.begin('E Supercharge', 'E');
      const b = state(s);
      if (b.evolved.E) s.spans.at(-1)!.name = 'E Supercharge (evolved)';
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      // 🎮 KS3: 1.2 s divided by (1 + bonus attack speed), at least 0.6 s. The PBE tooltip formula (1.2 − 0.4 × total AS) is wrong in game.
      const charged = s.busyUntil = t + Math.max(s.dv('E', 'MinimumChargeDuration'), s.dv('E', 'ChargeDurationSeconds') * BASE_AS / s.stat('attackSpeed'));
      s.nextAttackAt = Math.max(s.nextAttackAt, charged);
      s.at(charged, () => {
        const end = b.supercharge = charged + s.dv('E', 'ASDuration');
        s.setState(card, 'supercharge', true);
        s.buff(card, 'Supercharge', true);
        s.at(end, () => {
          if (b.supercharge !== end) return;
          s.setState(card, 'supercharge', false);
          s.buff(card, 'Supercharge', false);
        }, 'expiry');
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Killer Instinct', 'R', s.dv('R', 'RRange'));
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      const land = t + Math.max(0, a.flight ?? R_FLIGHT) / 3800;
      if (!s.concurrent) s.busyUntil = land;
      s.nextAttackAt = Math.min(s.nextAttackAt, land);
      // The shield is refreshed when the dash ends.
      s.shield(card, 'Killer Instinct', s.calc('R', 'RCalculatedShieldValue'), { duration: land - t + s.dv('R', 'RShieldDuration') });
    },
  },
};
