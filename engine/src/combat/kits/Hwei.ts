// Hwei: three subjects with three spells each on one shared cooldown and cost per subject, Stirring Lights charges
// and the Signature of the Visionary mark. Sources, assumptions and open questions: mechanics/champions/Hwei.md.
import type { Action, Sim, Kit } from '../sim.ts';
import { currentHp, type Target } from '../damage.ts';

const card = 'champion:Hwei';
const basis = 'PBE Hwei and League Wiki Notes, mechanics/champions/Hwei.md';
/** 📖 wiki: the signature explodes this long after its mark is consumed. */
const SIGNATURE_DELAY = 0.85;
/** 📖 wiki: Molten Fissure erupts 0.6 s after the cast in 7 steps 0.2 s apart, then each lava patch ticks every 0.25 s. */
const FISSURE = { delay: 0.6, step: 0.2, count: 7, tick: 0.25 };
/** 📖 wiki: Pool of Reflection adds to the shield every 0.264 s and is full after about 1.5 s. */
const POOL = { tick: 0.264, ticks: 6 };
const DESPAIR_TICK = 0.25;
const LIGHTS = 3;
const MONSTER_BOLT_CAP = 300;

export const SPELLS = {
  Q: [
    { value: 'QQ', label: 'QQ Devastating Fire' },
    { value: 'QW', label: 'QW Severing Bolt' },
    { value: 'QE', label: 'QE Molten Fissure' },
  ],
  W: [
    { value: 'WE', label: 'WE Stirring Lights' },
    { value: 'WQ', label: 'WQ Fleeting Current' },
    { value: 'WW', label: 'WW Pool of Reflection' },
  ],
  E: [
    { value: 'EQ', label: 'EQ Grim Visage' },
    { value: 'EW', label: 'EW Gaze of the Abyss' },
    { value: 'EE', label: 'EE Crushing Maw' },
  ],
};
const labelOf = (slot: 'Q' | 'W' | 'E', id: string) => SPELLS[slot].find(x => x.value === id)?.label;
const is = (slot: 'Q' | 'W' | 'E', id: string) => (a: Action) => (a.spell ?? SPELLS[slot][0].value) === id;

interface State {
  marks: Map<Target, { spell: string; until: number }>;
  /** The cast that consumed a target's mark cannot mark it again. */
  consumed: Map<Target, number>;
  lights: number; lightsEnd: number; current: number;
}
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { marks: new Map(), consumed: new Map(), lights: 0, lightsEnd: 0, current: 0 });
  return states.get(s)!;
}

/** Signature of the Visionary: a damaging ability marks, a different one consumes the mark. */
function signature(s: Sim, target: Target, spell: string) {
  const b = state(s);
  const mark = b.marks.get(target);
  const active = !!mark && mark.until > s.now;
  if (active && mark.spell !== spell) {
    b.marks.delete(target);
    b.consumed.set(target, s.instance);
    if (target === s.target) s.buff(card, 'Signature mark', false);
    s.at(s.now + SIGNATURE_DELAY, () => s.hit('P', 'Signature of the Visionary', s.calc('P', 'TotalDamage'), { target }));
    return;
  }
  if (!active && b.consumed.get(target) === s.instance) return;
  const until = s.now + s.dv('P', 'Duration');
  b.marks.set(target, { spell, until });
  if (target !== s.target) return;
  s.buff(card, 'Signature mark', true);
  s.at(until, () => { if (b.marks.get(target)?.until === until) s.buff(card, 'Signature mark', false); }, 'expiry');
}

function setLights(s: Sim, n: number) {
  state(s).lights = n;
  s.counter('Stirring Lights', n);
  s.buff(card, 'Stirring Lights', n > 0);
}

/**
 * Stirring Lights: an attack or ability hit spends a charge, whenever it was cast. 🎮 HW1, HW2: every tick of an
 * ability spends one too, and a charge spent by an ability belongs to that ability's cast, so it neither marks nor
 * detonates the signature. Spent by an attack it is a cast of its own.
 */
function lights(s: Sim, target: Target, area: boolean, attack: boolean) {
  const b = state(s);
  if (b.lights <= 0 || b.lightsEnd <= s.now) return;
  setLights(s, b.lights - 1);
  const raw = s.calc('W', 'OnHitDamage', 'HweiWE') * (area && !target.champion ? 0.5 : 1);
  s.hit('W:lights', 'Stirring Lights', raw, { target });
  s.restoreMana(s.dv('W', 'OnHitManaRestore', 'HweiWE'));
  if (attack) signature(s, target, 'WE');
}

/** A hit of a spell: its damage and CC, then the mark, then a Stirring Lights charge. */
function strike(s: Sim, hit: string, spell: string, label: string, raw: number, target: Target, cc?: number) {
  const c = Hwei.hits[hit];
  const ev = s.hit(hit, label, raw, { target, cc });
  signature(s, target, spell);
  lights(s, target, !!c.tags?.includes('AOE'), false);
  return ev;
}

/** Subjects cost nothing by themselves: the spell pays the subject's mana and starts its cooldown when it is cast. */
function cast(s: Sim, slot: string, label: string, range: number, time: number, then: (release: number, start: number) => void) {
  const t = s.begin(label, slot, range);
  s.spans.at(-1)!.name = label;
  s.spendMana(slot);
  const release = t + time;
  const done = () => {
    s.startCooldown(slot, release);
    s.castDone(slot, label);
    then(release, t);
  };
  if (!time) return done();
  s.busyUntil = release;
  s.at(release, done);
}

const sub = (s: Sim, slot: string, name: string) => s.spell(slot, name);
const reach = (s: Sim, slot: string, name: string) => sub(s, slot, name).castRange[s.rank(slot)];

export const Hwei: Kit = {
  alias: 'Hwei', priority: ['E', 'W', 'Q', 'R', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['AOE'], basis },
    Q: { damageType: 'magic', tags: ['AOE'], basis },
    'Q:bolt': { damageType: 'magic', tags: ['AOE'], basis },
    'Q:fissure': { damageType: 'magic', tags: ['AOE'], basis },
    'Q:lava': { damageType: 'magic', tags: ['AOE', 'Periodic'], cc: 'slow', basis },
    'W:lights': { damageType: 'magic', tags: ['Proc'], spell: false, basis, note: 'The wiki gives no classification. Treated as proc damage.' },
    E: { damageType: 'magic', cc: 'flee', basis },
    'E:gaze': { damageType: 'magic', cc: 'root', basis },
    'E:maw': { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    R: { damageType: 'magic', tags: ['AOE'], basis },
    'R:despair': { damageType: 'magic', tags: ['AOE', 'Periodic'], cc: 'slow', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 800, cast: 0.25 };
    if (slot === 'W') return { range: 0, cast: 0 };
    if (slot === 'E') return { range: 1100, cast: 0.25 };
    if (slot === 'R') return { range: 1300, cast: 0.25 };
  },
  ui: {
    area: ['Q', 'E', 'R'], instant: ['W'],
    variants: { Q: { param: 'spell', options: SPELLS.Q }, W: { param: 'spell', options: SPELLS.W }, E: { param: 'spell', options: SPELLS.E } },
    params: {
      Q: [
        { id: 'isolated', label: 'Only enemy hit (missing health bonus)', type: 'toggle', default: true, visible: is('Q', 'QW') },
        { id: 'lava', label: 'Time in the lava (s)', type: 'number', min: 0, max: 2.5, step: 0.25, hint: '2.5', visible: is('Q', 'QE') },
      ],
      E: [{ id: 'eye', label: 'Eye to target distance', type: 'number', min: 0, max: 350, step: 25, hint: '200', visible: is('E', 'EW') }],
    },
    hints: {
      Q: 'The three Disaster spells share one cooldown and mana cost. A different ability than the one that marked the target detonates the signature.',
      W: 'The three Serenity spells share one cooldown. Stirring Lights is instant: Shift+click to cast it while another spell is on its way. Every ability hit and tick spends a charge, but only a charge spent by an attack marks or detonates the signature.',
      E: 'The three Torment spells share one cooldown.',
      R: 'Sticks to the first champion hit, ticks for 3 s and then explodes.',
    },
  },
  notModeled: ['Wash Brush, slows and pulls, and shields or speed for allies are not modeled. Targets stay in place for delayed areas and the signature explosion.'],
  onEvent(s, ev) {
    if (ev.point === 'hit' && ev.tags.includes('BasicAttack') && ev.target && ev.attack === undefined) lights(s, ev.target, false, true);
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const id = a.spell ?? 'QQ';
      if (id === 'QW') {
        const sp = sub(s, 'Q', 'HweiQW');
        return cast(s, 'Q', labelOf('Q', id)!, reach(s, 'Q', 'HweiQW'), sp.mCastTime, release => {
          s.at(release + s.dv('Q', 'Delay', 'HweiQW'), () => {
            const targets = s.targetsHit(a.targets);
            for (const target of targets) {
              const base = s.calc('Q', 'Damage', 'HweiQW');
              const alone = (targets.length === 1 && a.isolated !== false) || s.hasCC(target, 'immobilize');
              const missing = Math.max(0, 1 - currentHp(target) / target.maxHp);
              const bonus = alone ? base * (s.dv('Q', 'BonusDamageMult', 'HweiQW') - 1) * missing : 0;
              // Minions take half of the bolt (MinionDamageMod).
              const mod = target.minion ? s.dv('Q', 'MinionDamageMod', 'HweiQW') : 1;
              strike(s, 'Q:bolt', id, 'Severing Bolt', (base + (target.champion ? bonus : Math.min(bonus, MONSTER_BOLT_CAP))) * mod, target);
            }
          });
        });
      }
      if (id === 'QE') {
        const sp = sub(s, 'Q', 'HweiQE');
        const range = reach(s, 'Q', 'HweiQE');
        return cast(s, 'Q', labelOf('Q', id)!, range, sp.mCastTime, release => {
          // The eruptions do not overlap: only the one under the target hits it.
          const index = Math.min(FISSURE.count - 1, Math.floor(s.distance / (range / FISSURE.count)));
          const stay = Math.max(0, Math.min(s.dv('Q', 'Duration', 'HweiQE'), a.lava ?? Infinity));
          s.at(release + FISSURE.delay + index * FISSURE.step, () => {
            const targets = s.targetsHit(a.targets);
            // Minions take 60% of the eruption and of the lava (MinionDamageRatio).
            const mod = (target: Target) => target.minion ? s.dv('Q', 'MinionDamageRatio', 'HweiQE') : 1;
            for (const target of targets) strike(s, 'Q:fissure', id, 'Molten Fissure', s.calc('Q', 'Damage', 'HweiQE') * mod(target), target);
            for (let k = 1; k * FISSURE.tick <= stay + 1e-9; k++) s.at(s.now + k * FISSURE.tick, () => {
              for (const target of targets) strike(s, 'Q:lava', id, 'Molten Fissure · lava', s.calc('Q', 'DamagePerSecond', 'HweiQE') * FISSURE.tick * mod(target), target, FISSURE.tick);
            });
          });
        });
      }
      if (id !== 'QQ') return s.warn(`Unknown Disaster spell "${id}"`);
      const sp = sub(s, 'Q', 'HweiQQ');
      cast(s, 'Q', labelOf('Q', id)!, reach(s, 'Q', 'HweiQQ'), sp.mCastTime, release => {
        const d = s.distance;
        s.at(release + d / sp.missile.speed, () => {
          for (const target of s.targetsHit(a.targets)) {
            const health = target.maxHp * s.dv('Q', 'BonusDamage', 'HweiQQ') / 100;
            const raw = s.calc('Q', 'Damage', 'HweiQQ') + (target.champion ? health : Math.min(health, s.dv('Q', 'MaxBonusDamage', 'HweiQQ')));
            strike(s, 'Q', id, 'Devastating Fire', raw, target);
          }
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const id = a.spell ?? 'WE';
      const b = state(s);
      if (id === 'WE') {
        return cast(s, 'W', labelOf('W', id)!, Infinity, 0, () => {
          const end = b.lightsEnd = s.now + s.dv('W', 'Duration', 'HweiWE');
          setLights(s, LIGHTS);
          s.at(end, () => { if (b.lightsEnd === end && b.lights) setLights(s, 0); }, 'expiry');
        });
      }
      // Only Stirring Lights has no cast time.
      if (s.concurrent) {
        s.warn(`${labelOf('W', id) ?? id} cannot overlap another action. Waiting for the previous action.`);
        s.concurrent = false;
      }
      if (id === 'WQ') {
        return cast(s, 'W', labelOf('W', id)!, Infinity, sub(s, 'W', 'HweiWQ').mCastTime, () => {
          const end = b.current = s.now + s.dv('W', 'AreaDuration', 'HweiWQ');
          s.setState(card, 'current', true);
          s.buff(card, 'Fleeting Current', true);
          s.at(end, () => {
            if (b.current !== end) return;
            s.setState(card, 'current', false);
            s.buff(card, 'Fleeting Current', false);
          }, 'expiry');
        });
      }
      if (id !== 'WW') return s.warn(`Unknown Serenity spell "${id}"`);
      cast(s, 'W', labelOf('W', id)!, Infinity, sub(s, 'W', 'HweiWW').mCastTime, (_, start) => {
        // The pool appears when the cast starts and keeps topping the shield up while Hwei stands in it.
        const first = s.calc('W', 'Tooltip_WWStartShieldAmount'), cap = s.calc('W', 'Tooltip_WWShieldAmount');
        const duration = s.dv('W', 'AreaDuration', 'HweiWW') + s.dv('W', 'ShieldDuration', 'HweiWW');
        s.shield(card, 'Pool of Reflection', first, { duration: duration - (s.now - start), cap });
        for (let k = 1; k <= POOL.ticks; k++) s.at(start + k * POOL.tick, () =>
          s.shield(card, 'Pool of Reflection', (cap - first) / POOL.ticks, { duration, cap }));
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const id = a.spell ?? 'EQ';
      if (id === 'EW') {
        const sp = sub(s, 'E', 'HweiEW');
        return cast(s, 'E', labelOf('E', id)!, reach(s, 'E', 'HweiEW') + s.dv('E', 'StareRadius', 'HweiEW'), sp.mCastTime, release => {
          const eye = Math.max(0, Math.min(s.dv('E', 'StareRadius', 'HweiEW'), a.eye ?? 200));
          const at = release + s.dv('E', 'SetupDelay', 'HweiEW') + s.dv('E', 'FireDelay', 'HweiEW') + eye / sp.missile.speed;
          s.at(at, () => strike(s, 'E:gaze', id, 'Gaze of the Abyss', s.calc('E', 'Damage', 'HweiEW'), s.target, s.dv('E', 'RootDuration', 'HweiEW')));
        });
      }
      if (id === 'EE') {
        const sp = sub(s, 'E', 'HweiEE');
        return cast(s, 'E', labelOf('E', id)!, reach(s, 'E', 'HweiEE'), sp.mCastTime, release => {
          s.at(release + s.dv('E', 'Delay', 'HweiEE'), () => {
            for (const target of s.targetsHit(a.targets)) strike(s, 'E:maw', id, 'Crushing Maw', s.calc('E', 'Damage', 'HweiEE'), target, 1.25);
          });
        });
      }
      if (id !== 'EQ') return s.warn(`Unknown Torment spell "${id}"`);
      const sp = sub(s, 'E', 'HweiEQ');
      cast(s, 'E', labelOf('E', id)!, reach(s, 'E', 'HweiEQ'), sp.mCastTime, release => {
        s.at(release + s.distance / sp.missile.speed, () =>
          strike(s, 'E', id, 'Grim Visage', s.calc('E', 'Damage', 'HweiEQ'), s.target, s.dv('E', 'FleeDuration', 'HweiEQ')));
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const sp = s.spell('R');
      cast(s, 'R', 'R Spiraling Despair', sp.castRange[s.rank('R')], sp.mCastTime, release => {
        s.at(release + s.distance / sp.missile.speed, () => {
          const targets = s.targetsHit(a.targets);
          const duration = s.dv('R', 'Duration');
          for (let k = 1; k * DESPAIR_TICK <= duration + 1e-9; k++) s.at(s.now + k * DESPAIR_TICK, () => {
            for (const target of targets) strike(s, 'R:despair', 'R', 'Spiraling Despair', s.calc('R', 'DamageOverTime') * DESPAIR_TICK, target, s.dv('R', 'SlowDuration'));
          });
          // Queued after the last tick of the same moment.
          s.at(s.now + duration, () => {
            for (const target of targets) strike(s, 'R', 'R', 'Spiraling Despair · explosion', s.calc('R', 'Damage'), target);
          });
        });
      });
    },
  },
};
