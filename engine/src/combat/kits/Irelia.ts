// Irelia: Ionian Fervor stacks, the single Unsteady mark, charged Defiant Dance and the two casts of Flawless Duet.
// Sources, assumptions and open questions: mechanics/champions/Irelia.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Irelia';
const basis = 'PBE Irelia and League Wiki Notes, mechanics/champions/Irelia.md';
/** 📖 wiki: Bladesurge on an Unsteady target leaves this much cooldown. */
const Q_RESET = 0.2;
/** 📖 wiki: the blades meet this long after the second one lands. */
const CONVERGE = 0.25;
/** Assumed time for an enemy to walk through the blade wall after the barrage. */
const WALL_DELAY = 0.5;

interface State { fervor: number; fervorEnd: number; watch: boolean; unsteady: Map<Target, number>; blade: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { fervor: 0, fervorEnd: 0, watch: false, unsteady: new Map(), blade: 0 });
  return states.get(s)!;
}
const maxFervor = (s: Sim) => s.dv('P', 'MaxStacks');

function setFervor(s: Sim, n: number) {
  state(s).fervor = n;
  s.setState(card, 'fervor', n);
  s.buff(card, 'Ionian Fervor (max)', n >= maxFervor(s));
}

function refreshFervor(s: Sim, until = s.now + s.dv('P', 'BuffDuration')) {
  const b = state(s);
  if (!b.fervor) return;
  b.fervorEnd = until;
  if (b.watch) return;
  b.watch = true;
  const check = (): void => {
    if (b.fervorEnd > s.now + 1e-6) return s.at(b.fervorEnd, check, 'expiry');
    b.watch = false;
    setFervor(s, 0);
  };
  s.at(b.fervorEnd, check, 'expiry');
}

/** One stack per champion hit by an ability, one in total for other enemies. */
function abilityHit(s: Sim, targets: Target[]) {
  const n = targets.filter(t => t.champion).length || Math.min(1, targets.length);
  if (!n) return;
  setFervor(s, Math.min(maxFervor(s), state(s).fervor + n));
  refreshFervor(s);
}

/** One mark per enemy. A second source only refreshes it. */
function unsteady(s: Sim, target: Target) {
  if (!target.champion && !target.epic) return;
  const b = state(s);
  const end = s.now + s.dv('E', 'MarkDuration');
  b.unsteady.set(target, end);
  if (target !== s.target) return;
  s.buff(card, 'Unsteady', true);
  s.at(end, () => { if (b.unsteady.get(target) === end) s.buff(card, 'Unsteady', false); }, 'expiry');
}

export const Irelia: Kit = {
  alias: 'Irelia', priority: ['E', 'R', 'Q', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    Q: { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, basis, note: 'Basic damage that also counts as spell damage and applies on-hit effects.' },
    W: { damageType: 'physical', tags: ['AOE'], basis },
    'E:duet': { damageType: 'magic', tags: ['AOE'], cc: 'stun', basis },
    R: { damageType: 'magic', tags: ['AOE'], basis },
    'R:wall': { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
  },
  freeRecast: (s, slot) => slot === 'E' && s.nextStage.E === 2,
  cooldownBase: (s, slot, base) => slot === 'Q' && s.rank('R') ? Math.max(0, base - s.dv('R', 'CooldownAmount')) : base,
  preview(slot, _, dv) {
    if (slot === 'Q') return { range: 600, cast: 0 };
    if (slot === 'W') return { range: 775, cast: dv('MaxDuration') + 0.25 };
    if (slot === 'E') return { range: 775, cast: 0 };
    if (slot === 'R') return { range: 1000, cast: 0.4 };
  },
  ui: {
    area: ['W', 'E', 'R'], instant: ['E'],
    stages: { E: ['Irelia_E', 'Irelia_E'] },
    params: {
      W: [{ id: 'charge', label: 'Charge time (s)', type: 'number', min: 0, max: 1.5, step: 0.05, hint: '1.5' }],
      R: [{ id: 'wall', label: 'Target walks through the blade wall', type: 'toggle', default: false }],
    },
    hints: {
      Q: 'Consumes Unsteady to leave only 0.2 s of cooldown. Wait for the mark to land before casting.',
      W: 'Damage grows for the first 0.75 s of the charge.',
      E: 'Cast twice. The blades meet, stun and mark Unsteady shortly after the second cast.',
      R: 'The barrage marks Unsteady. The wall hits and slows only enemies who cross it.',
    },
  },
  notModeled: ['Defiant Dance damage reduction, the disarm and minion damage of Bladesurge resets are not modeled. An unused second Flawless Duet cast deals no damage.'],
  start(s) {
    const n = Math.min(maxFervor(s), Number(s.state[card]?.fervor ?? 0));
    if (n > 0) {
      setFervor(s, n);
      refreshFervor(s);
    }
  },
  onEvent(s, ev) {
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !ev.target) return;
    const b = state(s);
    if (b.fervor >= maxFervor(s)) {
      const raw = s.dv('P', 'OnHitBaseDamage') + s.dv('P', 'OnHitPerLevel') * (s.sheet.level - 1) + 0.2 * (s.sheet.bonus.ad ?? 0);
      s.hit('P', 'Ionian Fervor', raw * ev.effectiveness, { target: ev.target });
    }
    if (ev.target.champion || ev.target.epic) refreshFervor(s);
  },
  actions: {
    Q(s) {
      if (!s.learned('Q')) return;
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const t = s.begin('Q Bladesurge', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      s.startCooldown('Q', t);
      s.castDone('Q');
      const d = s.distance;
      const arrive = s.busyUntil = t + d / (s.dv('Q', 'DashSpeedBonus') + s.stat('moveSpeed'));
      s.at(arrive, () => {
        const b = state(s);
        const target = s.target;
        // She ends 100 units past the target.
        s.moved('dash', card, d + 100, true, true);
        s.hit('Q', 'Bladesurge', s.calc('Q', target.champion ? 'ChampionDamage' : 'MinionDamage'), { target });
        s.heal(card, 'Bladesurge', s.calc('Q', 'HealAmount'));
        abilityHit(s, [target]);
        if ((b.unsteady.get(target) ?? 0) <= s.now) return;
        b.unsteady.delete(target);
        s.buff(card, 'Unsteady', false);
        s.cooldownUntil.Q = Math.min(s.cooldownUntil.Q, s.now + Q_RESET);
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Defiant Dance', 'W', s.spell('W').castRange[s.rank('W')]);
      const b = state(s);
      s.spendMana('W');
      s.castDone('W');
      const charge = Math.max(0, Math.min(s.dv('W', 'MaxDuration'), a.charge ?? s.dv('W', 'MaxDuration')));
      const release = t + charge;
      const end = s.busyUntil = release + s.spell('W', 'IreliaW2').spellCastTime;
      s.startCooldown('W', release);
      // Fervor does not run down during the charge and keeps at least 1 s after it (📖 wiki).
      if (b.fervor) refreshFervor(s, release + Math.max(1, b.fervorEnd - t));
      s.at(end, () => {
        const min = s.calc('W', 'MinDamageCalc');
        const raw = min + (s.calc('W', 'MaxDamageCalc') - min) * Math.min(1, charge / s.dv('W', 'ChargeTimeForMax'));
        const targets = s.targetsHit(a.targets);
        for (const target of targets) s.hit('W', 'Defiant Dance', raw, { target });
        abilityHit(s, targets);
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Flawless Duet', 'E', s.dv('E', 'MaxRange'));
      const b = state(s);
      const second = s.nextStage.E === 2;
      const span = s.spans.at(-1)!;
      span.stage = second ? 2 : 1;
      span.name = 'E' + span.stage + ' Flawless Duet';
      const travel = s.spell('E', 'IreliaEMissile').missile.travelTime;
      // Both casts are ability activations (📖 wiki Notes).
      s.castDone('E', span.name);
      if (!second) {
        s.spendMana('E');
        // 🎮 IR1: the cooldown runs from the second blade. Without one it is assumed to run from the end of the window.
        const expires = t + s.dv('E', 'BuffDuration');
        s.startCooldown('E', t);
        s.underlyingCooldown.E = expires + s.cooldownOf('E');
        recastWindow(s, 'E', 2, t + s.dv('E', 'CDBetweenCast'), expires, s.underlyingCooldown.E);
        b.blade = t + travel;
        return;
      }
      s.startCooldown('E', t);
      recastWindow(s, 'E', 0, 0, 0, s.cooldownUntil.E);
      delete s.underlyingCooldown.E;
      s.at(Math.max(b.blade, t + travel) + CONVERGE, () => {
        const targets = s.targetsHit(a.targets);
        for (const target of targets) {
          s.hit('E:duet', 'Flawless Duet', s.calc('E', 'TotalDamage'), { target, cc: s.dv('E', 'StunDuration') });
          unsteady(s, target);
        }
        abilityHit(s, targets);
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin("R Vanguard's Edge", 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        const d = s.distance;
        s.at(release + d / s.spell('R').missile.speed, () => {
          const targets = s.targetsHit(a.targets);
          for (const target of targets) {
            s.hit('R', "Vanguard's Edge", s.calc('R', 'MissileDamage'), { target, launchDistance: d });
            unsteady(s, target);
          }
          abilityHit(s, targets);
          if (!a.wall) return;
          s.at(s.now + WALL_DELAY, () => {
            for (const target of targets) s.hit('R:wall', "Vanguard's Edge · wall", s.calc('R', 'ZoneDamage'), { target, cc: s.dv('R', 'CCDuration') });
            abilityHit(s, targets);
          });
        });
      });
    },
  },
};
