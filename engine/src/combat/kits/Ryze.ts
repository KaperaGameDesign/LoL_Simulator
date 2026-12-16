// Ryze: Overload with its Rune charges and Flux bonus, Rune Prison, Spell Flux. Arcane Mastery is on the
// sheet (effects/champions/Ryze.json).
// Sources, assumptions and open questions: mechanics/champions/Ryze.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';

const card = 'champion:Ryze';
const basis = 'PBE Ryze and League Wiki Notes, mechanics/champions/Ryze.md';

interface State { flux: Map<Target, number>; runes: number; runesEnd: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { flux: new Map(), runes: 0, runesEnd: 0 });
  return states.get(s)!;
}
const fluxed = (s: Sim, target: Target) => (state(s).flux.get(target) ?? 0) > s.now + 1e-9;

function setFlux(s: Sim, target: Target, on: boolean) {
  const b = state(s);
  if (!on) {
    b.flux.delete(target);
    if (target === s.target) s.buff(card, 'Flux', false);
    return;
  }
  const end = s.now + s.dv('E', 'DebuffDuration');
  b.flux.set(target, end);
  if (target === s.target) s.buff(card, 'Flux', true);
  s.at(end, () => { if (b.flux.get(target) === end) setFlux(s, target, false); }, 'expiry');
}

function setRunes(s: Sim, n: number) {
  const b = state(s);
  b.runes = n;
  s.counter('Runes', n);
  if (!n) return;
  const end = b.runesEnd = s.now + s.dv('Q', 'RuneDuration');
  s.at(end, () => { if (b.runesEnd === end) setRunes(s, 0); }, 'expiry');
}

/** Rune Prison and Spell Flux: Overload comes off cooldown and a Rune is charged. */
function charge(s: Sim) {
  if (!s.rank('Q')) return;
  s.cooldownUntil.Q = Math.min(s.cooldownUntil.Q ?? 0, s.now);
  setRunes(s, Math.min(s.dv('Q', 'MaximumRunes'), state(s).runes + 1));
}

export const Ryze: Kit = {
  alias: 'Ryze', priority: ['Q', 'E', 'W', 'AA'],
  hits: {
    Q: { damageType: 'magic', basis, note: 'Deals more damage to a target with Flux and consumes it: 10% with no rank in Realm Warp, 40 / 70 / 100% by its rank.' },
    'Q:spread': { damageType: 'magic', tags: ['AOE'], basis, note: 'Overload bounces to other enemies with Flux.' },
    W: { damageType: 'magic', cc: 'slow', basis },
    'W:root': { damageType: 'magic', cc: 'root', basis, note: 'Against a target with Flux: a root instead of the slow. Consumes Flux.' },
    E: { damageType: 'magic', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 1000, cast: 0.25 };
    if (slot === 'W') return { range: 550, cast: 0.25 };
    if (slot === 'E') return { range: 550, cast: 0.25 };
    if (slot === 'R') return { range: 0, cast: 0 };
  },
  ui: {
    area: ['Q', 'E'], instant: ['R'],
    hints: {
      Q: 'Consumes Flux on the target for bonus damage and bounces to other enemies with Flux. W and E casts reset its cooldown and charge a Rune.',
      W: 'Slows for 1.5 s. Against a target with Flux it roots instead and consumes the Flux.',
      E: 'Marks the target and nearby enemies with Flux for 4 s.',
      R: 'No damage. The cast is instant here: the 2 s channel and the 0.75 s lock after the teleport are not modeled.',
    },
  },
  notModeled: ['Realm Warp is only a cast: no channel, teleport or lock. The movement speed from two Runes is not modeled. Spell Flux marks every enemy in the combo and does not spread farther from a target that already has Flux.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Overload', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        setRunes(s, 0);
        const d = s.distance;
        const target = s.target;
        s.at(release + d / s.spell('Q', 'RyzeQ').missile.speed, () => {
          const raw = s.calc('Q', 'QDamageCalc');
          if (!fluxed(s, target)) return void s.hit('Q', 'Overload', raw, { target, launchDistance: d });
          const amp = 1 + s.spell('R').dataValues.OverloadDamageBonus[s.rank('R')] / 100;
          const others = s.targetsHit(a.targets).filter(x => x !== target && fluxed(s, x));
          setFlux(s, target, false);
          s.hit('Q', 'Overload · Flux', raw * amp, { target, launchDistance: d });
          for (const other of others) {
            setFlux(s, other, false);
            s.hit('Q:spread', 'Overload · bounce', raw * amp, { target: other });
          }
        });
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Rune Prison', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        charge(s);
        const target = s.target;
        const root = fluxed(s, target);
        if (root) setFlux(s, target, false);
        s.hit(root ? 'W:root' : 'W', root ? 'Rune Prison · root' : 'Rune Prison', s.calc('W', 'WDamageCalc'), { target, cc: s.dv('W', 'CCDuration') });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Spell Flux', 'E', s.spell('E').castRange[s.rank('E')]);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        charge(s);
        const d = s.distance;
        const target = s.target;
        s.at(release + d / s.spell('E').missile.speed, () => {
          s.hit('E', 'Spell Flux', s.calc('E', 'EDamageCalc'), { target, launchDistance: d });
          for (const marked of new Set([target, ...s.targetsHit(a.targets)])) setFlux(s, marked, true);
        });
      });
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin('R Realm Warp', 'R');
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
    },
  },
};
