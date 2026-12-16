// Locke: Silver Stake on-hit, three Ritual Nails and the Soul Nails they leave, Soul Ignition, the Ashen Pursuit
// blink and the dash on the next attack command, and Purgatory's execute.
// Sources, PBE and wiki differences, assumptions and open questions: mechanics/champions/Locke.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp } from '../damage.ts';

const card = 'champion:Locke';
const basis = 'PBE Locke and League Wiki Notes, mechanics/champions/Locke.md';
/** 📖 wiki: 0.5 s static cooldown between nails. */
const NAIL_GAP = 0.5;
/** 📖 wiki: the totem rises 0.25 s after it lands. */
const TOTEM_DELAY = 0.25;
/** Soul Ignition's health cost and stored health are counted in steps of this length. */
const IGNITION_TICK = 0.25;
/** 🎮 LO3: the dash stays armed for 4 s after the blink. */
const PURSUIT_WINDOW = 4;
/** 🎮 LO2: the blink takes 0.25 s (the PBE data says 0.175 s). */
const BLINK_CAST = 0.25;
/** 🎮 LO2: the dash hits at once next to the target and 0.229 s later from its maximum range. */
const DASH_TRAVEL = 0.229;
/** 🎮 LO2: Locke can attack 0.361 s after a dash from melee range, 0.458 s after one from maximum range. */
const DASH_LOCK = [0.361, 0.458];

interface State {
  nails: Map<Target, { n: number; end: number }>;
  volley: { used: number; end: number } | null;
  ignition: number;
  /** Ashen Pursuit: the next attack command dashes until this time. */
  pursuit: number;
  marks: Map<Target, number>;
}
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { nails: new Map(), volley: null, ignition: 0, pursuit: 0, marks: new Map() });
  return states.get(s)!;
}
const sealed = (s: Sim) => Math.max(0, Number(s.state[card]?.sealed ?? 0));

function showNails(s: Sim, target: Target) {
  if (target === s.target) s.counter('Soul Nails', state(s).nails.get(target)?.n ?? 0);
}

function addNail(s: Sim, target: Target) {
  const b = state(s);
  const live = b.nails.get(target);
  const n = Math.min(s.dv('Q', 'MaxStacks'), (live && live.end > s.now ? live.n : 0) + 1);
  const mark = { n, end: s.now + s.dv('Q', 'NailDuration') };
  b.nails.set(target, mark);
  showNails(s, target);
  s.at(mark.end, () => {
    if (b.nails.get(target) !== mark) return;
    b.nails.delete(target);
    showNails(s, target);
  }, 'expiry');
  return n;
}

/** An attack or the Ashen Pursuit dash pulls every nail out: damage per nail, 20% and 40% more for two and three. */
function pullNails(s: Sim, target: Target) {
  const b = state(s);
  const mark = b.nails.get(target);
  if (!mark || mark.end <= s.now) return;
  b.nails.delete(target);
  showNails(s, target);
  const more = mark.n >= 3 ? s.dv('Q', 'ThreeMarkBonusPercent') : mark.n === 2 ? s.dv('Q', 'TwoMarkBonusPercent') : 0;
  s.hit('Q:nails', `Soul Nails (${mark.n})`, s.calc('Q', 'NailDamage') * mark.n * (1 + more / 100), { target });
}

/** Ritual Nails ends: the cooldown starts here, shorter for each nail left, and those nails return mana. */
function endVolley(s: Sim) {
  const b = state(s);
  const volley = b.volley;
  if (!volley) return;
  b.volley = null;
  const unused = s.dv('Q', 'Ammo') - volley.used;
  const refund = s.calc('Q', 'AmmoCooldownReset') * unused;
  s.nextStage.Q = 1;
  s.cooldownUntil.Q = s.now + s.cooldownOf('Q') * (1 - refund);
  if (refund > 0) s.restoreMana(s.manaCost('Q') * refund);
}

/** Purgatory: a marked champion at or below the threshold is executed, and the other marks start over. */
function execute(s: Sim, target: Target) {
  const b = state(s);
  const end = b.marks.get(target);
  if (!end || end <= s.now || !target.champion) return;
  const hp = currentHp(target);
  const threshold = s.dv('R', 'ExecutionThreshold') + s.dv('R', 'ExecuteThresholdPerStack') * sealed(s);
  if (hp <= 0 || hp > threshold * target.maxHp + 1e-9) return;
  b.marks.delete(target);
  for (const other of b.marks.keys()) b.marks.set(other, s.now + s.dv('R', 'Duration'));
  s.hit('R:execute', 'Purgatory · execute', hp + target.shield, { target });
}

export const Locke: Kit = {
  alias: 'Locke', priority: ['R', 'Q', 'E', 'W', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'Q:nails': { damageType: 'magic', basis, note: 'Spell damage when an attack or the Ashen Pursuit dash pulls the nails out.' },
    E: { damageType: 'magic', tags: ['AOE'], basis, note: 'Damage around the blink\'s landing point.' },
    'E:dash': { damageType: 'magic', basis, note: 'The dash is an ability cast on the attack command, not a basic attack. It applies on-hit effects to its primary target.' },
    'E:dashside': { damageType: 'magic', tags: ['AOE'], basis, note: 'Area damage to the other enemies in the dash path (📖 wiki).' },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'R:execute': { damageType: 'true', basis },
  },
  freeRecast: (s, slot) => slot === 'Q' && s.nextStage.Q > 1,
  // PBE keeps Ashen Pursuit's cooldown on the dash subspell (10 to 8 s by rank). In game it is 10 s at every rank
  // (🎮 LO3), so the rank 1 value is used.
  cooldownBase: (s, slot, base) => slot === 'E' ? s.spell('E', 'LockeEDashOut').cooldown[1] : base,
  preview(slot, _bonusAS, dv) {
    if (slot === 'Q') return { range: 950, cast: 0.25 };
    if (slot === 'W') return { range: 0, cast: 0 };
    if (slot === 'E') return { range: 425 + dv('Radius'), cast: 0.25 };
    if (slot === 'R') return { range: 1000, cast: 0.25 };
  },
  ui: {
    area: ['Q', 'E', 'R'], instant: ['W'],
    stages: { Q: ['Locke_Q', 'Locke_Q', 'Locke_Q'] },
    params: {
      W: [{ id: 'duration', label: 'Ends after (s)', type: 'number', min: 0.5, max: 5, step: 0.25, hint: '5 (full)' }],
      E: [{ id: 'blink', label: 'Blink lands next to the target (blink damage)', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'Three nails in 4 s, at least 0.5 s apart. Only the first costs mana. Each leaves a Soul Nail. The cooldown starts when the last nail is thrown or the 4 s end.',
      W: 'Attack speed for 5 s at the cost of 2% of current health a second. The health spent comes back when it ends.',
      E: 'Blinks up to 425 units. The next AA within 4 s is a dash instead: magic damage, on-hit effects, and it pulls Soul Nails. Turn the blink damage off to use it as a gap closer.',
      R: 'Hits 1 s after the cast starts. Marked champions are executed at low health for 5 s.',
    },
  },
  notModeled: ['Soul Ignition returns the health it cost, damage taken up to its cap and a simplified share for missing health and time. Its movement speed is not modeled. Purgatory\'s totem pick-up (cooldown refund, new Sealed stacks) and the Ashen Pursuit reset on a takedown are not modeled. The dash of Ashen Pursuit is an ability cast on the attack command: it does not use or reset the attack timer.'],
  onEvent(s, ev) {
    if (ev.point === 'damage' && ev.target) return execute(s, ev.target);
    if (ev.point !== 'hit' || !ev.target) return;
    const target = ev.target;
    // Silver Stake: from the minimum at full health to the maximum at none.
    const hp = ev.targetHp ?? currentHp(target);
    const missing = target.maxHp > 0 ? Math.max(0, Math.min(1, 1 - hp / target.maxHp)) : 0;
    const low = s.calc('P', 'MinOnHitDamage');
    s.hit('P', 'Silver Stake', (low + (s.calc('P', 'MaxOnHitDamage') - low) * missing) * ev.effectiveness, { target });
    if (ev.tags.includes('BasicAttack') && ev.attack === undefined) pullNails(s, target);
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      const t = s.begin('Q Ritual Nails', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      if (!b.volley) {
        s.spendMana('Q');
        const volley = b.volley = { used: 0, end: t + s.dv('Q', 'Duration') };
        // Assumed: the cooldown starts when Ritual Nails ends (endVolley). This first timer only covers a fight cut short.
        s.startCooldown('Q', t);
        s.at(volley.end, () => { if (b.volley === volley) endVolley(s); }, 'expiry');
      }
      const volley = b.volley!;
      const n = ++volley.used;
      const span = s.spans.at(-1)!;
      span.stage = n;
      span.name = `Q${n} Ritual Nails`;
      const last = n >= s.dv('Q', 'Ammo');
      s.nextStage.Q = last ? 1 : n + 1;
      s.cooldownUntil.Q = t + NAIL_GAP;
      const release = s.busyUntil = t + s.spell('Q', 'LockeQMissile').mCastTime;
      s.at(release, () => {
        s.castDone('Q', `Ritual Nails ${n} cast`);
        if (last) endVolley(s);
        const d = s.distance;
        s.at(release + d / s.spell('Q', 'LockeQMissile').missile.speed, () => {
          for (const target of s.targetsHit(a.targets)) {
            const stacks = addNail(s, target);
            s.hit('Q', `Ritual Nails ${n}`, s.calc('Q', 'MissileDamage'), { target, cc: s.dv('Q', 'SlowDuration' + stacks), launchDistance: d });
          }
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Soul Ignition', 'W');
      const b = state(s);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      const full = s.dv('W', 'BaseDuration');
      const duration = Math.max(IGNITION_TICK, Math.min(full, a.duration ?? full));
      const end = b.ignition = t + duration;
      s.setState(card, 'ignition', true);
      s.buff(card, 'Soul Ignition', true);
      let spent = 0;
      const before = s.damageTaken;
      const burn = (): void => {
        if (b.ignition !== end) return;
        const cost = s.hp * s.dv('W', 'HealthCost') * IGNITION_TICK;
        spent += cost;
        s.takeDamage('true', cost);
        if (s.now + IGNITION_TICK <= end + 1e-9) s.at(s.now + IGNITION_TICK, burn);
      };
      s.at(t + IGNITION_TICK, burn);
      s.at(end, () => {
        if (b.ignition !== end) return;
        b.ignition = 0;
        s.setState(card, 'ignition', false);
        s.buff(card, 'Soul Ignition', false);
        const taken = Math.max(0, s.damageTaken - before - spent);
        const max = s.stat('hp');
        const floor = s.calc('W', 'MaxHealingThreshold');
        const missing = max > floor ? Math.max(0, Math.min(1, (max - s.hp) / (max - floor))) : 0;
        const extra = s.calc('W', 'AdditionalHeal') * missing * duration / full;
        s.heal(card, 'Soul Ignition', spent + Math.min(taken, s.calc('W', 'DamageRestoreAmount')) + extra);
      }, 'expiry');
    },
    AA(s, a) {
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      if (b.pursuit <= s.now) return s.basicAttack();
      // Ashen Pursuit is armed: the attack command becomes the dash.
      const dashRange = s.stat('attackRange') + s.dv('E', 'BonusRange');
      const t = s.begin('E Ashen Pursuit · dash', undefined, dashRange);
      b.pursuit = 0;
      s.buff(card, 'Ashen Pursuit', false);
      const far = Math.max(0, Math.min(1, (s.distance - s.stat('attackRange')) / s.dv('E', 'BonusRange')));
      const land = t + DASH_TRAVEL * far;
      s.busyUntil = t + DASH_LOCK[0] + (DASH_LOCK[1] - DASH_LOCK[0]) * far;
      s.at(land, () => {
        if (s.distance > dashRange + 1e-6 && s.motion.mode !== 'legacy') return s.warn('Ashen Pursuit: target outside the dash range');
        s.moved('dash', card, Math.max(0, s.distance - 100), true);
        s.targetsHit(a.targets).forEach((target, n) => {
          s.hit(n ? 'E:dashside' : 'E:dash', 'Ashen Pursuit · dash', s.calc('E', 'DashDamage'), { target, ...(n ? {} : { onHit: 1 }) });
          pullNails(s, target);
        });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const reach = s.spell('E').castRange[s.rank('E')];
      const onto = a.blink !== false;
      const dashRange = s.stat('attackRange') + s.dv('E', 'BonusRange');
      const t = s.begin('E Ashen Pursuit', 'E', reach + (onto ? s.dv('E', 'Radius') : dashRange));
      const b = state(s);
      s.spendMana('E');
      const arrive = s.busyUntil = t + BLINK_CAST;
      s.at(arrive, () => {
        s.startCooldown('E', arrive);
        s.castDone('E');
        s.moved('blink', card, Math.min(reach, Math.max(0, s.distance - (onto ? 100 : dashRange))), true);
        if (onto) for (const target of s.targetsHit(a.targets)) s.hit('E', 'Ashen Pursuit · blink', s.calc('E', 'OnHitDamage'), { target });
        const end = b.pursuit = arrive + PURSUIT_WINDOW;
        s.buff(card, 'Ashen Pursuit', true);
        s.at(end, () => {
          if (b.pursuit !== end) return;
          b.pursuit = 0;
          s.buff(card, 'Ashen Pursuit', false);
        }, 'expiry');
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Purgatory', 'R', s.spell('R').castRange[s.rank('R')]);
      const b = state(s);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        s.at(release + s.spell('R').missile.travelTime + TOTEM_DELAY, () => {
          const targets = s.targetsHit(a.targets);
          for (const target of targets) if (target.champion) b.marks.set(target, s.now + s.dv('R', 'Duration'));
          if (targets.includes(s.target)) {
            s.buff(card, 'Purgatory', true);
            const check = (): void => {
              const end = b.marks.get(s.target);
              if (end && end > s.now + 1e-9) return s.at(end, check, 'expiry');
              s.buff(card, 'Purgatory', false);
            };
            s.at(s.now + s.dv('R', 'Duration'), check, 'expiry');
          }
          for (const target of targets) s.hit('R', 'Purgatory', s.calc('R', 'Damage'), { target, cc: s.dv('R', 'SlowDuration') });
        });
      });
    },
  },
};
