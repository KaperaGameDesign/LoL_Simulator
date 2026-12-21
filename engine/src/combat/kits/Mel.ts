// Mel: Searing Brilliance bolts on the next attack, Overwhelm stacks with their execute, the Radiant Barrage volley
// and Golden Eclipse scaling with stacks.
// Sources, PBE and wiki differences, assumptions and open questions: mechanics/champions/Mel.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp, mitigation } from '../damage.ts';

const card = 'champion:Mel';
const basis = 'PBE Mel and League Wiki Notes, mechanics/champions/Mel.md';
/** 🎮 ME2: the bonus bolts of one attack land spread over about this long, whether there are 3 or 9. */
const BOLT_SPREAD = 0.32;
/** 🎮 ME1: explosion times after the first one, for rank 1 (6) and rank 5 (10, the seventh interpolated). */
const BARRAGE: Record<number, number[]> = {
  6: [0, 0.097, 0.167, 0.299, 0.438, 0.569],
  10: [0, 0.069, 0.132, 0.201, 0.264, 0.299, 0.351, 0.403, 0.465, 0.5],
};
/** Other ranks: evenly spaced over a length between the two measured volleys. */
function barrage(count: number) {
  if (BARRAGE[count]) return BARRAGE[count];
  const length = 0.569 + (0.5 - 0.569) * Math.max(0, Math.min(1, (count - 6) / 4));
  return Array.from({ length: count }, (_, i) => length * i / Math.max(1, count - 1));
}
/** 📖 wiki: the field of Solar Snare ticks 8 times a second. Default time the target spends in it. */
const FIELD_DEFAULT = 0.5;

interface State { pendingUntil: number; bolts: number; boltsEnd: number; stacks: Map<Target, { n: number; end: number }>; detonating: boolean }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { pendingUntil: 0, bolts: 0, boltsEnd: 0, stacks: new Map(), detonating: false });
  return states.get(s)!;
}
const stacksOn = (s: Sim, target: Target) => {
  const live = state(s).stacks.get(target);
  return live && live.end > s.now ? live.n : 0;
};

const canUlt = (s: Sim) => s.targets.some(target => target.champion && stacksOn(s, target) > 0);
function pending(s: Sim, at: number) {
  state(s).pendingUntil = Math.max(state(s).pendingUntil, at);
}

function setBolts(s: Sim, n: number) {
  const b = state(s);
  b.bolts = n;
  s.counter('Searing Brilliance', n);
  if (!n) return;
  const end = b.boltsEnd = s.now + s.dv('P', 'BonusAttackDuration');
  s.at(end, () => { if (b.boltsEnd === end) setBolts(s, 0); }, 'expiry');
}

/** Share of magic damage the target takes, without amplifiers (📖 wiki: the threshold ignores them). */
function magicTaken(s: Sim, target: Target) {
  const reduction = s.hooks ? s.hooks.targetReduction(s, target) : target.reduction;
  const none = { flat: 0, percent: 0, bonusPercent: 0 };
  return mitigation('magic', { ...target, reduction }, { armor: none, magic: { flat: s.stat('magicPenFlat'), percent: s.stat('magicPenPercent'), bonusPercent: 0 } }) * target.receivedMult;
}

/** One damage instance adds a stack. If the stored damage would already kill, the new stack detonates it instead. */
function overwhelm(s: Sim, target: Target) {
  const b = state(s);
  const before = stacksOn(s, target);
  const hp = currentHp(target);
  if (hp <= 0) return;
  const show = () => { if (target === s.target) s.counter('Overwhelm', stacksOn(s, target)); };
  if (before > 0) {
    // Against minions the flat part of the stored damage is 55% (FlatMinionMod).
    const stored = s.calc('R', 'PassiveFlatDamage') * (target.minion ? s.dv('R', 'FlatMinionMod') : 1) + s.calc('R', 'PassiveStackDamage') * before;
    if (stored * magicTaken(s, target) >= hp + target.shield - 1e-9) {
      b.stacks.delete(target);
      show();
      b.detonating = true;
      s.hit('P:overwhelm', `Overwhelm (${before})`, stored, { target });
      b.detonating = false;
      return;
    }
  }
  const mark = { n: before + 1, end: s.now + s.dv('P', 'OverwhelmDuration') };
  b.stacks.set(target, mark);
  show();
  s.at(mark.end, () => {
    if (b.stacks.get(target) !== mark) return;
    b.stacks.delete(target);
    show();
  }, 'expiry');
}

export const Mel: Kit = {
  alias: 'Mel', priority: ['Q', 'E', 'R', 'AA'],
  rules: { R: { needs: ['Q'] } },
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis, note: 'Searing Brilliance bolts fired with the attack.' },
    'P:overwhelm': { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    Q: { damageType: 'magic', tags: ['AOE', 'Periodic'], basis },
    'W:reflect': { damageType: 'magic', tags: ['AOE'], basis },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'root', basis },
    'E:field': { damageType: 'magic', tags: ['AOE', 'Periodic'], cc: 'slow', basis },
    'R:blast': { damageType: 'magic', basis },
  },
  // Golden Eclipse needs Overwhelm on a champion.
  sustainedReady: (s, slot) => slot === 'R' && !canUlt(s) ? Infinity : 0,
  preview(slot) {
    if (slot === 'Q') return { range: 950, cast: 0.35 };
    if (slot === 'W') return { range: 0, cast: 0 };
    if (slot === 'E') return { range: 1000, cast: 0.25 };
    if (slot === 'R') return { range: 25000, cast: 0.75 };
  },
  ui: {
    area: ['Q', 'E'], instant: ['W'],
    params: {
      Q: [{ id: 'bolts', label: 'Explosions that hit the target', type: 'number', min: 1, max: 10, step: 1, hint: 'all' }],
      W: [{ id: 'reflected', label: 'Projectiles reflected', type: 'number', min: 0, max: 7, step: 1, hint: '0' }],
      E: [{ id: 'field', label: 'Time in the field (s)', type: 'number', min: 0, max: 3, step: 0.125, hint: '0.5' }],
    },
    hints: {
      AA: 'Every ability cast stores 3 bolts (up to 9) for the next attack. Each attack, bolt and ability hit adds an Overwhelm stack.',
      Q: 'The explosions land over 0.5 to 0.57 s and Mel can act as soon as the 0.35 s cast ends. The first hit deals the full damage, later ones the smaller amount. A champion hit shortens the cooldown.',
      W: 'Shields Mel. Reflected projectiles come back 0.75 s later as bolts.',
      E: 'The root is longer the farther the orb travelled. The field around the orb ticks 8 times a second: about 0.5 s when the orb passes through the target, about 1.2 s when it stops on it at maximum range.',
      R: 'Damage grows with Overwhelm stacks on the target. Waits for an incoming hit if necessary. Skipped without Overwhelm.',
    },
  },
  notModeled: ['Overwhelm\'s execute compares the stored damage after magic resistance with the target\'s health and shield. Rebuttal\'s movement speed and the slow of Solar Snare\'s field are not modeled. Mel is assumed free to act once Radiant Barrage\'s 0.35 s cast ends.'],
  onEvent(s, ev) {
    const b = state(s);
    if (ev.point === 'cast' && ev.slot && ['Q', 'W', 'E', 'R'].includes(ev.slot)) {
      setBolts(s, Math.min(s.dv('P', 'MaxPassiveBonusMissiles'), b.bolts + s.dv('P', 'PassiveBonusMissiles')));
      return;
    }
    if (ev.point === 'attack' && !ev.slot && s.attackMissileSpeed()) pending(s, s.now + s.distance / s.attackMissileSpeed());
    if (ev.point === 'attack' && ev.tags.includes('BasicAttack') && ev.attack === undefined && !ev.slot && b.bolts > 0 && b.boltsEnd > s.now) {
      const n = b.bolts;
      setBolts(s, 0);
      const target = ev.target ?? s.target;
      const d = s.distance;
      const flight = d / s.spell('P', 'MelPassiveBonusMissileLeft').missile.speed;
      const gap = n > 1 ? BOLT_SPREAD / (n - 1) : 0;
      for (let i = 0; i < n; i++) s.at(s.now + flight + gap * i, () =>
        s.hit('P', 'Searing Brilliance', s.calc('P', 'PassiveBonusMissileDamage'), { target, launchDistance: d }));
      return;
    }
    // Attacks, bolts and ability hits: one stack per damage instance. Item and rune damage adds none.
    if (ev.point === 'damage' && ev.damage && ev.target && !b.detonating && ev.damage.key.startsWith(card)) overwhelm(s, ev.target);
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Radiant Barrage', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const count = s.dv('Q', 'Count');
        const n = Math.max(1, Math.min(count, Math.round(a.bolts ?? count)));
        const d = s.distance;
        const first = release + d / s.spell('Q', 'MelQMissileBase').missile.speed;
        pending(s, first);
        const offsets = barrage(count);
        const targets = s.targetsHit(a.targets);
        for (let i = 0; i < n; i++) s.at(first + offsets[i], () => {
          for (const target of targets) s.hit('Q', 'Radiant Barrage', s.calc('Q', i ? 'SubsequentDamage' : 'InitialDamage'), { target, launchDistance: d });
        });
        // The refund comes once after the whole volley has landed.
        s.at(first + offsets[count - 1], () => {
          if (targets.some(x => x.champion) && s.cooldownUntil.Q > s.now) s.cooldownUntil.Q = Math.max(s.now, s.cooldownUntil.Q - s.calc('Q', 'CDRefundChampHit'));
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Rebuttal', 'W');
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      s.shield(card, 'Rebuttal', s.calc('W', 'TotalShield'), { duration: s.dv('W', 'BuffDuration') });
      const n = Math.max(0, Math.min(s.dv('W', 'MaxRetaliation'), Math.round(a.reflected ?? 0)));
      if (!n) return;
      const target = s.target;
      pending(s, t + s.dv('W', 'Duration'));
      s.at(t + s.dv('W', 'Duration'), () => {
        const d = s.distance;
        pending(s, s.now + d / s.spell('W', 'MelWRetaliationMis1').missile.speed);
        s.at(s.now + d / s.spell('W', 'MelWRetaliationMis1').missile.speed, () => {
          for (let i = 0; i < n; i++) s.hit('W:reflect', 'Rebuttal · bolt', s.calc('W', i ? 'SubsequentDamage' : 'InitialDamage'), { target, launchDistance: d });
        });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const reach = s.spell('E').castRange[s.rank('E')];
      const t = s.begin('E Solar Snare', 'E', reach);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const d = s.distance;
        const impact = release + d / s.spell('E').missile.speed;
        pending(s, impact);
        s.at(impact, () => {
          const share = Math.max(0, Math.min(1, d / reach));
          const root = s.dv('E', 'RootDurationMin') + (s.dv('E', 'RootDurationMax') - s.dv('E', 'RootDurationMin')) * share;
          const targets = s.targetsHit(a.targets);
          // Minions take half of the orb and of the field (MinionMod).
          const mod = (target: Target) => target.minion ? s.dv('E', 'MinionMod') : 1;
          for (const target of targets) s.hit('E', 'Solar Snare', s.calc('E', 'Damage') * mod(target), { target, cc: root, launchDistance: d });
          const step = 1 / s.dv('E', 'AreaTicksPerSecond');
          const stay = Math.max(0, a.field ?? FIELD_DEFAULT);
          for (let at = step; at <= stay + 1e-9; at += step) s.at(s.now + at, () => {
            for (const target of targets) s.hit('E:field', 'Solar Snare · field', s.calc('E', 'AreaDamagePerSecond') * step * mod(target), { target, cc: s.dv('E', 'AreaSlowDuration') });
          });
        });
      });
    },
    R(s) {
      if (!s.learned('R')) return;
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      // Let a projectile already in flight apply the first stack, without waiting for unrelated timers.
      while (!canUlt(s) && s.now < s.deadline && s.now < state(s).pendingUntil) {
        s.runUntil(Math.min(s.nextEvent(), state(s).pendingUntil, s.deadline));
      }
      const gate = () => canUlt(s) ? undefined : 'R: no Overwhelm stacks';
      const t = s.begin('R Golden Eclipse', 'R', Infinity, gate);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        for (const target of s.targets) {
          const n = stacksOn(s, target);
          if (n) s.hit('R:blast', `Golden Eclipse (${n} stacks)`, s.calc('R', 'UltFlatDamage') + s.calc('R', 'UltStackDamage') * n, { target });
        }
      });
    },
  },
};
