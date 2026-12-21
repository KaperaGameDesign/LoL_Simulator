// Malzahar: Malefic Visions ticks refreshed by Q and R, Voidlings with their own attack timer, the Nether Grasp
// channel and its Null Zone.
// Sources, assumptions and open questions: mechanics/champions/Malzahar.md.
import type { Sim, Kit } from '../sim.ts';
import { currentHp, type Target } from '../damage.ts';
import { growth } from '../../stats.ts';

const card = 'champion:Malzahar';
const basis = 'PBE Malzahar and League Wiki Notes, mechanics/champions/Malzahar.md';
/** 📖 wiki pet stats: Voidling attack speed 0.665 at level 1, 0.891 at 18 (2% per level on the growth curve). */
const VOIDLING_AS = 0.665;
const VOIDLING_AS_GROWTH = 0.02;
/** 🎮 MZ1: the first Voidling appears 0.57 s after the cast (0.07 s over SummonDelay), the next ones 0.5 s apart. */
const VOIDLING_LAG = 0.07;
/** 🎮 MZ1: a Voidling lands its first attack 1.07 s after it spawns. */
const VOIDLING_FIRST = 1.07;
/** 🎮 MZ1: the first Voidling of a cast attacks again 0.52 s after its first attack, then on its normal timer. */
const VOIDLING_SECOND = 0.52;
/** 📖 wiki: Void Swarm summons within 150 units, Voidlings then chase. The cast range used here. */
const SWARM_RANGE = 600;
/** 📖 wiki: Null Zone ticks every 0.5 s, the beam and Malefic Visions every 0.25 s. */
const ZONE_TICK = 0.5;
const ZONE_DEFAULT = 3;

interface State { swarm: number; visions: Map<Target, { end: number }> }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) {
    const cap = s.dv('W', 'StackCap') || 2;
    states.set(s, { swarm: Math.max(0, Math.min(cap, Number(s.state[card]?.swarm ?? cap))), visions: new Map() });
  }
  return states.get(s)!;
}

/** Zz'Rot Swarm: every other ability cast stores a Voidling. */
function store(s: Sim) {
  const b = state(s);
  if (!s.rank('W')) return;
  b.swarm = Math.min(s.dv('W', 'StackCap'), b.swarm + 1);
  s.counter("Zz'Rot Swarm", b.swarm);
}

/** Call of the Void and Nether Grasp restart the duration of Malefic Visions. */
function refresh(s: Sim, target: Target) {
  const dot = state(s).visions.get(target);
  if (dot && dot.end > s.now - 1e-9) dot.end = s.now + s.dv('E', 'Duration');
}

export const Malzahar: Kit = {
  alias: 'Malzahar', priority: ['E', 'W', 'Q', 'R', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'silence', basis },
    W: { damageType: 'magic', tags: ['Pet'], basis, note: 'Voidling attacks: pet damage that applies spell effects. All Voidlings of one cast share its cast instance.' },
    E: { damageType: 'magic', tags: ['Periodic'], basis },
    'E:execute': { damageType: 'true', tags: ['Periodic'], basis, note: 'Minions only: a tick that leaves one at or below the threshold kills it.' },
    R: { damageType: 'magic', tags: ['Periodic'], cc: 'suppression', basis },
    'R:zone': { damageType: 'magic', tags: ['AOE', 'Periodic'], basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 900, cast: 0.65 };
    if (slot === 'W') return { range: SWARM_RANGE, cast: 0 };
    if (slot === 'E') return { range: 650, cast: 0.25 };
    if (slot === 'R') return { range: 700, cast: 2.5 };
  },
  ui: {
    area: ['Q'], instant: ['W'],
    params: {
      R: [{ id: 'channel', label: 'Channel (s)', type: 'number', min: 0.25, max: 2.5, step: 0.25, hint: '2.5', cut: 0.5 },
        { id: 'zone', label: 'Target stays in the Null Zone (s)', type: 'number', min: 0, max: 5, step: 0.5, hint: '3' }],
    },
    hints: {
      Q: 'Hits 0.4 s after the cast. Restarts Malefic Visions on the target.',
      W: 'Summons a Voidling plus one per stored stack (other ability casts store up to 2). They attack on their own.',
      E: 'Damage every 0.25 s for 4 s. Q and R restart the duration.',
      R: 'Channel of up to 2.5 s with a tick every 0.25 s. The Null Zone under the target ticks every 0.5 s for 5 s.',
    },
  },
  notModeled: ['Void Shift, the spread of Malefic Visions on a kill and its mana refund are not modeled. Voidlings always attack the primary target and never die early. Their attack interval comes from the wiki pet stats, the first attacks from a measurement at 650 units.'],
  start(s) {
    if (s.rank('W')) s.counter("Zz'Rot Swarm", state(s).swarm);
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Call of the Void', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        store(s);
        s.at(release + s.dv('Q', 'DelayPostCast'), () => {
          for (const target of s.targetsHit(a.targets)) {
            s.hit('Q', 'Call of the Void', s.calc('Q', 'TotalDamageTooltip'), { target, cc: s.dv('Q', 'SilenceDuration') });
            refresh(s, target);
          }
        });
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Void Swarm', 'W', SWARM_RANGE);
      const b = state(s);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      const count = 1 + b.swarm;
      b.swarm = 0;
      s.counter("Zz'Rot Swarm", 0);
      const delay = s.dv('W', 'SummonDelay');
      const interval = 1 / (VOIDLING_AS * (1 + VOIDLING_AS_GROWTH * growth(Math.min(18, s.sheet.level))));
      const life = s.dv('W', 'VoidlingDuration');
      for (let i = 0; i < count; i++) {
        const spawn = t + VOIDLING_LAG + delay * (i + 1);
        let bites = 0;
        const bite = (): void => {
          const target = s.target;
          // 📖 wiki: Voidlings deal triple damage (LaneMinionMod) to a minion that has Malefic Visions on it.
          const infected = target.minion && (b.visions.get(target)?.end ?? 0) > s.now - 1e-9;
          const mod = target.epic ? s.dv('W', 'EpicMonsterMod') : infected ? s.dv('W', 'LaneMinionMod') : 1;
          s.hit('W', 'Voidling ' + (i + 1), s.calc('W', 'VoidlingBonusDamageTooltip') * mod, { target });
          const next = s.now + (++bites === 1 && i === 0 ? VOIDLING_SECOND : interval);
          if (next <= spawn + life + 1e-9) s.at(next, bite);
        };
        s.at(spawn + VOIDLING_FIRST, bite);
      }
    },
    E(s) {
      if (!s.learned('E')) return;
      const t = s.begin('E Malefic Visions', 'E', s.spell('E').castRange[s.rank('E')]);
      const b = state(s);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').spellCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        store(s);
        const target = s.target;
        const tick = s.dv('E', 'SecondsPerTick');
        const duration = s.dv('E', 'Duration');
        const live = b.visions.get(target);
        if (live && live.end > s.now) {
          live.end = s.now + duration;
          return;
        }
        const dot = { end: release + duration };
        b.visions.set(target, dot);
        if (target === s.target) s.buff(card, 'Malefic Visions', true);
        const pulse = (): void => {
          s.hit('E', 'Malefic Visions', s.calc('E', 'TotalDamage') * tick / duration, { target });
          // A tick that leaves a minion at or below the threshold kills it.
          const left = target.minion ? currentHp(target) : 0;
          if (left > 0 && left <= s.calc('E', 'MinionExecuteThreshold') + 1e-9) s.hit('E:execute', 'Malefic Visions · execute', left + target.shield, { target });
          if (s.now + tick <= dot.end + 1e-9) return s.at(s.now + tick, pulse);
          b.visions.delete(target);
          if (target === s.target) s.buff(card, 'Malefic Visions', false);
        };
        s.at(release + tick, pulse);
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Nether Grasp', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      store(s);
      const full = s.dv('R', 'SuppressDuration');
      const channel = Math.max(0, Math.min(full, a.channel ?? full));
      const ticks = s.dv('R', 'BeamDamageTicks');
      const step = full / ticks;
      const target = s.target;
      s.busyUntil = t + channel;
      s.applyCC('suppression', channel, target);
      for (let i = 1; i <= ticks && step * i <= channel + 1e-9; i++) s.at(t + step * i, () => {
        s.hit('R', 'Nether Grasp', s.calc('R', 'TotalDamageTooltip') / ticks, { target });
        refresh(s, target);
      });
      // Null Zone: MaxHealthDamage % (+0.5% per 100 AP) of maximum health per second.
      const stay = Math.max(0, Math.min(s.dv('R', 'ZoneDuration'), a.zone ?? ZONE_DEFAULT));
      for (let at = ZONE_TICK; at <= stay + 1e-9; at += ZONE_TICK) s.at(t + at, () => {
        const share = (s.dv('R', 'MaxHealthDamage') + s.dv('R', 'MaxHealthRatio') * s.stat('ap')) / 100 * ZONE_TICK;
        const raw = share * target.maxHp;
        s.hit('R:zone', 'Null Zone', target.champion ? raw : Math.min(raw, s.dv('R', 'NeutralMonsterDamageCap')), { target });
      });
    },
  },
};
