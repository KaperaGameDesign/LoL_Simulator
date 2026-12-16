// Vel'Koz: Organic Deconstruction stacks and Research, Plasma Fission, Void Rift on two charges with its two hits,
// Tectonic Disruption and the channelled Life Form Disintegration Ray.
// Sources, assumptions and open questions: mechanics/champions/Velkoz.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { ammo, type Stock } from '../charges.ts';

const basis = 'PBE Velkoz and League Wiki Notes, mechanics/champions/Velkoz.md';
/** 🎮 VK1: from 525 units the rift hits 0.618 s after the cast starts and collapses at 1.583 s (📖 wiki: it opens 0.25 s after the cast). */
const RIFT = { open: 0.25, speed: 525 / 0.368, collapse: 1.583 };
/**
 * 🎮 VK2, rank 1 on a dummy from no stacks: ten strikes at these times after the cast starts, 14/13 of the tooltip's
 * damage in all (485 for a tooltip of 450). The readings per strike were unclear: the damage is spread evenly. Every
 * third strike from the second adds a Deconstruction stack.
 */
const RAY = {
  delay: 0.25, length: 2.6, total: 14 / 13,
  at: [0.042, 0.576, 0.847, 1.111, 1.375, 1.646, 1.91, 2.181, 2.444, 2.708],
  stacks: [1, 4, 7],
};

interface Mark { count: number; until: number; researched: number }
interface State { marks: Map<Target, Mark>; rifts?: Stock }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { marks: new Map() });
  return states.get(s)!;
}
function mark(s: Sim, target: Target) {
  const marks = state(s).marks;
  if (!marks.has(target)) marks.set(target, { count: 0, until: 0, researched: 0 });
  const m = marks.get(target)!;
  if (s.now > m.until + 1e-9) m.count = 0;
  return m;
}
function show(s: Sim, target: Target, m: Mark) {
  if (target === s.targets[0]) s.counter('Deconstruction', m.count);
}

/** Organic Deconstruction: the third stack deals true damage and marks a champion as Researched for 7 s. */
function deconstruct(s: Sim, target: Target) {
  const m = mark(s, target);
  const duration = s.dv('P', 'Duration');
  m.count++;
  m.until = s.now + duration;
  if (m.count >= s.dv('P', 'MaxStacks')) {
    m.count = 0;
    s.hit('P', 'Organic Deconstruction', s.calc('P', 'TotalDamage'), { target });
    if (target.champion) m.researched = s.now + duration;
  } else if (m.researched > s.now) m.researched = s.now + duration;
  show(s, target, m);
  const until = m.until;
  s.at(until, () => { if (m.until === until && m.count) { m.count = 0; show(s, target, m); } }, 'expiry');
}

export const Velkoz: Kit = {
  alias: 'Velkoz', priority: ['E', 'W', 'Q', 'R', 'AA'],
  hits: {
    P: { damageType: 'true', tags: ['Proc'], spell: false, basis, note: 'The third Deconstruction stack.' },
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    W: { damageType: 'magic', tags: ['AOE'], basis, note: 'The rift opening.' },
    'W:collapse': { damageType: 'magic', tags: ['AOE'], basis, note: 'The rift collapsing.' },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'airborne', basis },
    R: { damageType: 'magic', tags: ['AOE', 'Periodic'], cc: 'slow', basis, note: 'A tick of the ray.' },
    'R:true': { damageType: 'true', tags: ['AOE', 'Periodic'], cc: 'slow', basis, note: 'A tick of the ray on a Researched champion.' },
  },
  onEvent(s, ev) {
    // 📖 wiki: basic attacks refresh the stacks and the Research.
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !ev.target) return;
    const m = mark(s, ev.target);
    const duration = s.dv('P', 'Duration');
    if (m.count) {
      const until = m.until = s.now + duration;
      const target = ev.target;
      s.at(until, () => { if (m.until === until && m.count) { m.count = 0; show(s, target, m); } }, 'expiry');
    }
    if (m.researched > s.now) m.researched = s.now + duration;
  },
  preview(slot) {
    if (slot === 'Q') return { range: 1100, cast: 0.25 };
    if (slot === 'W') return { range: 1105, cast: 0 };
    if (slot === 'E') return { range: 800, cast: 0.25 };
    if (slot === 'R') return { range: 1550, cast: RAY.delay + RAY.length };
  },
  ui: {
    area: ['Q', 'W', 'E', 'R'], instant: ['W'],
    params: {
      R: [{ id: 'channel', label: 'Channel time (s)', type: 'number', min: 1, max: RAY.length, step: 0.1, hint: 'full 2.6 s', cut: 1 }],
    },
    hints: {
      Q: 'The direct bolt (1300). Adds a Deconstruction stack.',
      W: 'Two charges, no cast time. The rift damages as it opens and again when it collapses: two stacks.',
      E: 'Lands 0.25 to 0.55 s after the cast, by the distance. Knocks up for 0.75 s and adds a stack.',
      R: 'Ten strikes over 2.6 s, about 108% of the tooltip in all, and a stack every third strike. Researched champions take true damage.',
    },
  },
  notModeled: ['Plasma Fission\'s split bolts, the mana it restores on a kill and Tectonic Disruption\'s knockback are not modeled. The ray always stays on the target.'],
  actions: {
    Q(s) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Plasma Fission', 'Q', s.spell('Q', 'VelkozQMissile').castRange[1]);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const target = s.target;
        const d = s.distance;
        s.at(release + d / s.spell('Q', 'VelkozQMissile').missile.speed, () => {
          // 📖 wiki: the damage comes before the Deconstruction stack.
          s.hit('Q', 'Plasma Fission', s.calc('Q', 'TotalDamage'), { target, cc: s.dv('Q', 'SlowDuration'), launchDistance: d });
          deconstruct(s, target);
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const b = state(s);
      b.rifts ??= ammo(s, 'W', 'Void Rift charges');
      const t = s.begin('W Void Rift', 'W', 1105);
      s.spendMana('W');
      s.startCooldown('W', t);
      b.rifts.spend(s.cooldownOf('W'));
      s.castDone('W');
      const targets = s.targetsHit(a.targets);
      s.at(t + RIFT.open + s.distance / RIFT.speed, () => {
        for (const target of targets) {
          s.hit('W', 'Void Rift', s.calc('W', 'InitialDamage'), { target });
          deconstruct(s, target);
        }
      });
      s.at(t + RIFT.collapse, () => {
        for (const target of targets) {
          s.hit('W:collapse', 'Void Rift (collapse)', s.calc('W', 'SecondaryDamage'), { target });
          deconstruct(s, target);
        }
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const reach = s.spell('E').castRange[s.rank('E')];
      const t = s.begin('E Tectonic Disruption', 'E', reach);
      s.spendMana('E');
      const release = s.busyUntil = t + 0.25;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const [min, max] = [s.dv('E', 'MinDetonationTime'), s.dv('E', 'MaxDetonationTime')];
        s.at(release + min + (max - min) * Math.min(1, s.distance / reach), () => {
          for (const target of s.targetsHit(a.targets)) {
            s.hit('E', 'Tectonic Disruption', s.calc('E', 'TotalDamage'), { target, cc: s.dv('E', 'StunDuration') });
            deconstruct(s, target);
          }
        });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Life Form Disintegration Ray', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      // Assumed: the cooldown starts with the cast.
      s.startCooldown('R', t);
      s.castDone('R');
      const length = Math.min(RAY.length, Math.max(1, Number(a.channel ?? RAY.length)));
      const start = t + RAY.delay;
      const end = s.busyUntil = start + length;
      const targets = s.targetsHit(a.targets);
      RAY.at.forEach((offset, i) => {
        if (t + offset > end + 1e-9) return;
        s.at(t + offset, () => {
          for (const target of targets) {
            if (RAY.stacks.includes(i)) deconstruct(s, target);
            const researched = mark(s, target).researched > s.now;
            s.hit(researched ? 'R:true' : 'R', 'Life Form Disintegration Ray', s.calc('R', 'TotalDamage') * RAY.total / RAY.at.length, { target, cc: 1 });
          }
        });
      });
    },
  },
};
