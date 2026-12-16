// Lissandra: Ice Shard, Ring of Frost, the Glacial Path claw with its blink, and Frozen Tomb on an enemy or herself.
// Sources, assumptions and open questions: mechanics/champions/Lissandra.md.
import type { Sim, Kit } from '../sim.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Lissandra';
const basis = 'PBE Lissandra and League Wiki Notes, mechanics/champions/Lissandra.md';
/** 📖 wiki: Ice Shard reaches 825 units, Ring of Frost 275 around Lissandra, Frozen Tomb's ice 550. */
const SHARD_RANGE = 825;
const RING_RADIUS = 275;
const TOMB_RADIUS = 550;
/** 📖 wiki: the claw starts at 1200 speed and slows to 640 over 1.25 s, up to 1025 units. */
const CLAW = { speed: 1200, end: 640, over: 1.25, range: 1025 };
/** 📖 wiki: the recast opens 0.5 s after the cast and stays for about 0.25 s after the claw stops. */
const CLAW_RECAST = 0.5;
const CLAW_LINGER = 0.25;
/** 📖 wiki: Frozen Tomb's ice spreads over 1.5 s. */
const TOMB_SPREAD = 1.5;

const slowdown = (CLAW.speed - CLAW.end) / CLAW.over;
/** Distance the claw has covered t seconds after it left. */
export function clawAt(t: number) {
  const x = CLAW.speed * Math.max(0, Math.min(t, CLAW.over)) - slowdown * Math.max(0, Math.min(t, CLAW.over)) ** 2 / 2;
  return Math.min(CLAW.range, x);
}
/** Seconds the claw needs to cover a distance. */
export function clawTime(distance: number) {
  const d = Math.min(distance, CLAW.range);
  return (CLAW.speed - Math.sqrt(CLAW.speed ** 2 - 2 * slowdown * d)) / slowdown;
}

const states = new WeakMap<Sim, { claw: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { claw: 0 });
  return states.get(s)!;
}

export const Lissandra: Kit = {
  alias: 'Lissandra', priority: ['R', 'Q', 'W', 'E', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'root', basis },
    E: { damageType: 'magic', tags: ['AOE'], basis },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'stun', basis },
    'R:self': { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
  },
  freeRecast: (s, slot) => slot === 'E' && s.nextStage.E === 2,
  // The blink is a choice: Sustained never takes it on its own.
  sustainedReady: (s, slot) => slot === 'E' && s.nextStage.E === 2 ? Infinity : 0,
  preview(slot) {
    if (slot === 'Q') return { range: SHARD_RANGE, cast: 0.25 };
    if (slot === 'W') return { range: RING_RADIUS, cast: 0 };
    if (slot === 'E') return { range: CLAW.range, cast: 0.25 };
    if (slot === 'R') return { range: TOMB_RADIUS, cast: 0.375 };
  },
  ui: {
    area: ['Q', 'W', 'E', 'R'], instant: ['W'],
    stages: { E: ['Lissandra_E', 'Lissandra_E'] },
    stageLabels: { E: ['E', 'E blink'] },
    variants: { R: { param: 'on', options: [{ value: 'enemy', label: 'Frozen Tomb on the enemy' }, { value: 'self', label: 'Frozen Tomb on herself' }] } },
    hints: {
      Q: 'Passes through every enemy in the line and slows them.',
      W: 'No cast time. Roots enemies within 275 units.',
      E: 'The claw damages enemies it passes. Recast after 0.5 s to blink to where the claw is.',
      R: 'On an enemy: a 1.5 s stun. On herself: 2.5 s of stasis with a heal. Both damage enemies in the ice.',
    },
  },
  notModeled: ['Iceborn Subjugation (Frozen Thralls) and the slow of Frozen Tomb\'s ice are not modeled. The claw\'s position follows a steady slowdown from 1200 to 640 speed.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Ice Shard', 'Q', SHARD_RANGE);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        s.at(release + d / s.spell('Q', 'LissandraQMissile').missile.speed, () => {
          for (const target of s.targetsHit(a.targets)) s.hit('Q', 'Ice Shard', s.calc('Q', 'TotalDamage'), { target, cc: s.dv('Q', 'SlowDuration'), launchDistance: d });
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Ring of Frost', 'W', RING_RADIUS);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      for (const target of s.targetsHit(a.targets)) s.hit('W', 'Ring of Frost', s.calc('W', 'TotalDamage'), { target, cc: s.dv('W', 'SnareDuration') });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const b = state(s);
      // The stage is known only once the first cast has left.
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      if (s.nextStage.E === 2) {
        const t = s.begin('E Glacial Path (blink)', 'E');
        s.spans.at(-1)!.stage = 2;
        recastWindow(s, 'E', 0, 0, 0, s.underlyingCooldown.E);
        delete s.underlyingCooldown.E;
        // 📖 wiki Notes: the recast counts as an ability cast too.
        s.castDone('E', 'Glacial Path blink');
        s.moved('blink', card, clawAt(t - b.claw), true, true);
        return;
      }
      const t = s.begin('E Glacial Path', 'E', CLAW.range);
      s.spans.at(-1)!.stage = 1;
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').spellCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        b.claw = release;
        s.underlyingCooldown.E = s.cooldownUntil.E;
        recastWindow(s, 'E', 2, release + CLAW_RECAST, release + clawTime(CLAW.range) + CLAW_LINGER, s.underlyingCooldown.E);
        const d = s.distance;
        s.at(release + clawTime(d), () => {
          for (const target of s.targetsHit(a.targets)) s.hit('E', 'Glacial Path', s.calc('E', 'TotalDamage'), { target, launchDistance: d });
        });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const self = a.on === 'self';
      const t = s.begin(self ? 'R Frozen Tomb (self)' : 'R Frozen Tomb', 'R', TOMB_RADIUS);
      s.spendMana('R');
      if (self) {
        s.startCooldown('R', t);
        s.castDone('R');
        const stasis = s.dv('R', 'SelfCastDuration');
        s.busyUntil = t + stasis;
        // The heal grows with missing health at the cast, up to double.
        const missing = Math.max(0, 1 - s.hp / s.stat('hp'));
        const total = s.calc('R', 'HealAmount') * (1 + s.dv('R', 'SelfCastMissingHPRatio') * missing);
        s.refreshRegen(card + ':R', 'Frozen Tomb', stasis, () => total / stasis);
        const start = s.dv('R', 'StartingAoESize');
        const reach = TOMB_SPREAD * Math.max(0, Math.min(1, (s.distance - start) / (TOMB_RADIUS - start)));
        s.at(t + reach, () => {
          for (const target of s.targetsHit(a.targets)) s.hit('R:self', 'Frozen Tomb', s.calc('R', 'CalculatedDamage'), { target, cc: 0.5 });
        });
        return;
      }
      const release = s.busyUntil = t + s.spell('R', 'LissandraREnemy').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        s.targetsHit(a.targets).forEach((target, i) =>
          s.hit('R', 'Frozen Tomb', s.calc('R', 'CalculatedDamage'), { target, cc: i ? 0 : s.dv('R', 'EnemyCastDuration') }));
      });
    },
  },
};
