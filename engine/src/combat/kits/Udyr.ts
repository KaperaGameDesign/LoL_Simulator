// Udyr: four stances that empower the next two attacks, the shared 1.5 s cooldown between them, Awaken (a second
// cast of the stance Udyr is in) on the Awakened Spirit cooldown, and Monk Training.
// Sources, assumptions and open questions: mechanics/champions/Udyr.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Udyr';
const basis = 'PBE Udyr and League Wiki Notes, mechanics/champions/Udyr.md';
const SLOTS = ['Q', 'W', 'E', 'R'] as const;
type Slot = (typeof SLOTS)[number];
const NAMES: Record<Slot, string> = { Q: 'Wilding Claw', W: 'Iron Mantle', E: 'Blazing Stampede', R: 'Wingborne Storm' };
/** 📖 wiki: Awaken is a recast of the same ability 0.25 to 5 s after entering the stance. */
const AWAKEN = { from: 0.25, to: 5 };
/** A stance empowers the next two attacks. */
const STANCE_ATTACKS = 2;
/** 📖 wiki: an Awakened Claw attack calls six lightning strikes over 1 s. */
const LIGHTNING_GAP = 0.2;
/** 🎮 UD3: both storms tick first 0.0625 s after the cast and then every 0.5347 s: eight ticks in 4 s, each worth half a second. */
const STORM = { first: 0.0625, gap: 0.5347222222, worth: 0.5 };
/** 🎮 UD2: Iron Mantle, Blazing Stampede and Wingborne Storm cost 40 mana at level 1 and 23 at level 18 (the PBE data holds a flat 40). */
const COST = { first: 40, last: 23 };
/** PBE: the storm around Udyr reaches 370 units (plus the target's size). */
const STORM_REACH = 370 + 65;

interface State {
  stance?: Slot;
  /** Empowered attacks left in the stance, and whether the stance is Awakened. */
  left: number;
  awakened: boolean;
  /** When Awakened Spirit is ready, and its full cooldown. */
  awakenAt: number;
  claw: number;
  clawAwake: number;
  lightning: { left: number; until: number };
  monk: { left: number; until: number };
  mantle: boolean;
  stampede: Map<Target, number>;
  storm: number;
  glacial: number;
  /** True while an Awakened cast or its damage is being announced: items and runes take it as the ultimate. */
  ultimate: boolean;
}
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) {
    states.set(s, {
      left: 0, awakened: false, awakenAt: s.state[card]?.awaken === false ? spiritCooldown(s) : 0, claw: 0, clawAwake: 0,
      lightning: { left: 0, until: 0 }, monk: { left: 0, until: 0 }, mantle: false, stampede: new Map(), storm: 0, glacial: 0, ultimate: false,
    });
  }
  return states.get(s)!;
}
/** 📖 wiki: Awakened Spirit's cooldown (50 to 20 s by level) takes ultimate haste. */
/** 📖 wiki Notes: Awakened casts count as the ultimate for Experimental Hexplate, Zeke's Convergence and Axiom Arcanist; the lightning of Awakened Wilding Claw and the Awakened storm also for Malignance. */
function asUltimate<T>(s: Sim, run: () => T): T {
  const b = state(s);
  const before = b.ultimate;
  b.ultimate = true;
  try { return run(); } finally { b.ultimate = before; }
}
const spiritCooldown = (s: Sim) => s.calc('P', 'UltCD') * 100 / (100 + s.stat('ultimateAbilityHaste'));

/** The attack speed and life steal Udyr has right now, written to the card. */
function refresh(s: Sim) {
  const b = state(s);
  const claw = s.learned('Q') ? (b.clawAwake > s.now ? s.calc('Q', 'EmpoweredTotalAS') : b.claw > s.now ? s.dv('Q', 'AttackSpeedBase') : 0) : 0;
  const monk = b.monk.left > 0 && b.monk.until > s.now ? s.calc('P', 'AttackSpeed') : 0;
  s.setState(card, 'as', claw + monk);
  s.setState(card, 'ls', b.mantle && b.left > 0 && s.learned('W') ? s.dv('W', 'LifeSteal') * (b.awakened ? s.dv('W', 'HealAttackMult') : 1) : 0);
}
function later(s: Sim, t: number) {
  s.at(t, () => refresh(s), 'expiry');
}

/** Entering a stance, or Awakening the one Udyr is in. */
function enter(s: Sim, slot: Slot, awaken: boolean) {
  const b = state(s);
  if (b.stance && b.stance !== slot && s.nextStage[b.stance] === 2) {
    recastWindow(s, b.stance, 0, 0, 0, s.underlyingCooldown[b.stance] ?? s.cooldownUntil[b.stance]);
    delete s.underlyingCooldown[b.stance];
  }
  b.stance = slot;
  b.left = STANCE_ATTACKS;
  b.awakened = awaken;
  b.mantle = slot === 'W';
  // Monk Training: the next two attacks within 4 s are faster and refund Awakened Spirit.
  b.monk = { left: 2, until: s.now + s.dv('P', 'AttackSpeedDuration') };
  later(s, b.monk.until);
  s.buff(card, 'Awakened', awaken);
  for (const x of SLOTS) s.buff(card, NAMES[x], x === slot);
}

function lightning(s: Sim, target: Target) {
  for (let i = 0; i < s.dv('Q', 'Bounces'); i++) {
    s.at(s.now + i * LIGHTNING_GAP, () => asUltimate(s, () => {
      // Each strike has a minimum against minions (LightningDamageToMinionsMin).
      const raw = s.calc('Q', 'EmpoweredLightningBonus') * target.maxHp;
      return s.hit('Q:lightning', 'Wilding Claw (lightning)', target.minion ? Math.max(raw, s.calc('Q', 'LightningDamageToMinionsMin')) : raw, { target });
    }));
  }
}

function storm(s: Sim, glacial: boolean, targets: Target[]) {
  const b = state(s);
  const id = s.now;
  if (glacial) b.glacial = id; else b.storm = id;
  const ticks = Math.round(s.dv('R', 'BuffDuration') / STORM.worth);
  for (let i = 0; i < ticks; i++) {
    s.at(id + STORM.first + i * STORM.gap, () => {
      if ((glacial ? b.glacial : b.storm) !== id) return;
      // The storm around Udyr needs him close; the glacial storm follows the enemy.
      if (!glacial && s.distance > STORM_REACH) return;
      const tick = () => {
        for (const target of targets) {
          // Minions take a share of the storm's ticks that grows with Udyr's level (DamageToMinions_Scaling).
          const mod = target.minion ? s.calc('R', 'DamageToMinions_Scaling') : 1;
          s.hit('R', glacial ? 'Wingborne Storm (glacial)' : 'Wingborne Storm', s.calc('R', 'StormDamage') * STORM.worth * mod, { target, cc: STORM.gap });
          if (glacial) s.hit('R:glacial', 'Wingborne Storm (max health)', s.calc('R', 'PercentHPBlast') * target.maxHp / ticks, { target });
        }
      };
      if (glacial) asUltimate(s, tick); else tick();
    });
  }
}

/** The stance's own effect at the cast: `a.targets` enemies are near. */
function effect(s: Sim, slot: Slot, awaken: boolean, targets: Target[]) {
  const b = state(s);
  if (slot === 'Q') {
    const duration = s.dv('Q', awaken ? 'AttackSpeedDurationEmpowered' : 'AttackSpeedDurationBase');
    if (awaken) {
      b.clawAwake = s.now + duration;
      b.lightning = { left: STANCE_ATTACKS, until: s.now + duration };
    }
    b.claw = Math.max(b.claw, s.now + duration);
    later(s, s.now + duration);
  }
  if (slot === 'W') {
    const shield = () => s.shield(card + ':W', awaken ? 'Iron Mantle (Awakened)' : 'Iron Mantle', s.calc('W', awaken ? 'RecastShield' : 'TotalShield'), { duration: s.dv('W', 'ShieldDuration') });
    if (awaken) asUltimate(s, shield); else shield();
    if (awaken) {
      const ticks = Math.round(s.dv('W', 'ShieldDuration') / 0.25);
      const each = s.calc('W', 'RecastHeal') / ticks;
      for (let i = 1; i <= ticks; i++) s.at(s.now + i * 0.25, () => s.heal(card, 'Iron Mantle', each));
    }
  }
  if (slot === 'R') {
    if (awaken) b.storm = 0;
    storm(s, awaken, targets);
  }
}

function cast(s: Sim, slot: Slot, a: { targets?: number }) {
  if (!s.learned(slot)) return;
  const b = state(s);
  // Whether this is an Awaken is known only once the action before it has finished.
  s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
  const awaken = s.nextStage[slot] === 2 && b.stance === slot;
  const t = s.begin(`${slot} ${NAMES[slot]}${awaken ? ' (Awaken)' : ''}`, slot);
  s.spans.at(-1)!.stage = awaken ? 2 : 1;
  const others = SLOTS.filter(x => x !== slot);
  if (awaken) {
    recastWindow(s, slot, 0, 0, 0, s.underlyingCooldown[slot] ?? s.cooldownUntil[slot]);
    delete s.underlyingCooldown[slot];
    // 🎮 UD1: the Awaken puts the ability on its full cooldown again.
    s.startCooldown(slot, t);
    b.awakenAt = t + spiritCooldown(s);
    s.counter('Awakened Spirit cooldown', b.awakenAt - t);
    s.at(b.awakenAt, () => s.counter('Awakened Spirit cooldown', 0), 'expiry');
    for (const x of others) s.cooldownUntil[x] = Math.max(s.cooldownUntil[x] ?? 0, t + s.dv('P', 'GlobalCDEmpowered'));
  } else {
    s.spendMana(slot);
    s.startCooldown(slot, t);
    for (const x of others) s.cooldownUntil[x] = Math.max(s.cooldownUntil[x] ?? 0, t + s.dv('P', 'GlobalCD'));
  }
  const done = () => s.castDone(slot, `${NAMES[slot]}${awaken ? ' (Awaken)' : ''} cast`);
  if (awaken) asUltimate(s, done); else done();
  enter(s, slot, awaken);
  effect(s, slot, awaken, s.targetsHit(a.targets));
  refresh(s);
  if (awaken) return;
  // The Awaken window: only while Awakened Spirit is ready in time.
  const ready = Math.max(t + AWAKEN.from, b.awakenAt);
  if (ready > t + AWAKEN.to - 1e-9) return;
  s.underlyingCooldown[slot] = s.cooldownUntil[slot];
  recastWindow(s, slot, 2, ready, t + AWAKEN.to, s.underlyingCooldown[slot]);
}

export const Udyr: Kit = {
  alias: 'Udyr', priority: ['Q', 'R', 'AA'],
  // Every ability has six ranks and none is an ultimate.
  rankCap: (_slot, level) => Math.min(6, Math.floor((level + 1) / 2)),
  rules: { R: { basic: true } },
  manaCost: (s, slot) => slot === 'W' || slot === 'E' || slot === 'R' ? Math.round(COST.first + (COST.last - COST.first) * (s.sheet.level - 1) / 17) : undefined,
  ultimate: (s, trigger) => state(s).ultimate && trigger.slot !== undefined,
  hits: {
    'Q:claw': { damageType: 'physical', tags: ['Proc', 'OnHit'], basis, note: 'Claw stance: maximum health on the next two attacks.' },
    'Q:onhit': { damageType: 'physical', tags: ['Proc', 'OnHit'], spell: false, basis, note: 'On-hit damage for 4 s after the cast.' },
    'Q:lightning': { damageType: 'magic', tags: ['AOE'], basis, note: 'Awakened: six strikes over 1 s after each of two attacks.' },
    R: { damageType: 'magic', tags: ['AOE', 'Periodic'], cc: 'slow', basis, note: 'A storm tick every 0.5 s.' },
    'R:glacial': { damageType: 'magic', tags: ['AOE', 'Periodic'], basis, note: 'Awakened: maximum health over the storm.' },
    'R:pulse': { damageType: 'magic', tags: ['AOE'], basis, note: 'Storm stance: the next two attacks pulse.' },
  },
  freeRecast: (s, slot) => s.nextStage[slot] === 2,
  onEvent(s, ev) {
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || ev.slot || !ev.target) return;
    const b = state(s);
    const target = ev.target;
    if (b.monk.left > 0 && b.monk.until > s.now) {
      b.monk.left--;
      // 📖 wiki: each of the two attacks refunds 5% of Awakened Spirit's cooldown, unless under 1 s is left.
      if (b.awakenAt - s.now >= 1) {
        b.awakenAt -= spiritCooldown(s) * s.dv('P', 'UltCDReduction');
        s.counter('Awakened Spirit cooldown', Math.max(0, b.awakenAt - s.now));
      }
    }
    if (b.claw > s.now && s.learned('Q')) s.hit('Q:onhit', 'Wilding Claw (on-hit)', s.calc('Q', 'OnHitDamage'), { target });
    if (b.lightning.left > 0 && b.lightning.until > s.now) {
      b.lightning.left--;
      lightning(s, target);
    }
    if (b.stance === 'E' && s.learned('E') && (b.stampede.get(target) ?? 0) <= s.now) {
      b.stampede.set(target, s.now + s.dv('E', 'ICD'));
      s.applyCC('stun', s.dv('E', 'StunDuration'), target);
    }
    if (b.left > 0) {
      if (b.stance === 'Q') s.hit('Q:claw', 'Wilding Claw', s.calc('Q', b.awakened ? 'Q2TotalOnHitHPDamage' : 'MaxHPOnHit1') * target.maxHp, { target });
      if (b.stance === 'W') s.heal(card, 'Iron Mantle (on-hit)', s.calc('W', b.awakened ? 'LifeOnHitAwakened' : 'LifeOnHit'));
      if (b.stance === 'R') for (const x of s.targets) s.hit('R:pulse', 'Wingborne Storm (pulse)', s.calc('R', 'PulseDamage'), { target: x });
      b.left--;
    }
    refresh(s);
  },
  preview(slot) {
    if (SLOTS.includes(slot as Slot)) return { range: slot === 'R' ? 370 : 600, cast: 0 };
  },
  ui: {
    area: ['R'],
    stages: { Q: ['Udyr_Q', 'Udyr_Q'], W: ['Udyr_W', 'Udyr_W'], E: ['Udyr_E', 'Udyr_E'], R: ['Udyr_R', 'Udyr_R'] },
    stageLabels: { Q: ['Q', 'Q Awaken'], W: ['W', 'W Awaken'], E: ['E', 'E Awaken'], R: ['R', 'R Awaken'] },
    hints: {
      Q: 'Attack speed and on-hit damage for 4 s; the next two attacks deal maximum health damage. Cast again within 5 s to Awaken: more attack speed and lightning on two attacks.',
      W: 'A shield, and life steal with a heal on the next two attacks. Awakened: a second shield, a heal over 4 s and doubled attack healing.',
      E: 'The next attack stuns for 0.75 s (once per target every few seconds). No damage.',
      R: 'A storm around Udyr for 4 s; the next two attacks pulse. Awakened: a storm that follows the enemy and deals maximum health damage.',
    },
  },
  notModeled: ['Movement speed, the Stampede lunge and crowd control immunity are not modeled. Awakened lightning always strikes the attacked target. For items and runes the Awakened casts are the ultimate (Experimental Hexplate, Zeke\'s Convergence, Malignance, Axiom Arcanist); Cloud Dragon Soul\'s speed is not modeled. Each cast puts the other abilities on a 1.5 s cooldown (0.5 s after an Awaken).'],
  actions: {
    AA(s) {
      const b = state(s);
      s.basicAttack({
        dynamicRange: () => s.stat('attackRange')
          + (b.stance === 'Q' && b.left > 0 && s.learned('Q') ? s.dv('Q', 'AttackRange') : 0)
          + (b.stance === 'E' && b.awakened && s.learned('E') ? s.dv('E', 'EmpoweredBonusRange') : 0),
      });
    },
    Q: (s, a) => cast(s, 'Q', a),
    W: (s, a) => cast(s, 'W', a),
    E: (s, a) => cast(s, 'E', a),
    R: (s, a) => cast(s, 'R', a),
  },
};
