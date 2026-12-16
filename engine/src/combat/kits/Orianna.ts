// Orianna: the Ball is either on Orianna or on the enemy. Q moves it to the enemy, E brings it back, W and R
// fire from where it is and wait for it to stop.
// Sources, assumptions and open questions: mechanics/champions/Orianna.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';

const card = 'champion:Orianna';
const basis = 'PBE Orianna and League Wiki Notes, mechanics/champions/Orianna.md';
/** 📖 wiki: effect radius of Dissonance around the Ball. Shockwave's radius is in the PBE data. */
const DISSONANCE_RADIUS = 225;

interface State {
  /** Where the Ball is, or where it is flying to. */
  on: 'self' | 'enemy';
  /** The Ball is in flight until this time. */
  moving: number;
  stacks: number;
  stacksEnd: number;
  stacksOn?: Target;
}
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { on: 'self', moving: 0, stacks: 0, stacksEnd: 0 });
  return states.get(s)!;
}

/** The Ball's effects reach the enemy when it sits on them, or when it is on Orianna and they stand close enough. */
const reaches = (s: Sim, radius: number) => state(s).on === 'enemy' || s.distance <= radius;

function show(s: Sim) {
  const home = state(s).on === 'self' && state(s).moving <= s.now + 1e-9;
  s.setState(card, 'home', home);
  s.buff(card, 'Ball on the enemy', state(s).on === 'enemy' && state(s).moving <= s.now + 1e-9);
}

/** W, E and R are held until the Ball stops (📖 wiki: buffered casts). The span shows the wait. */
function hold(s: Sim, slot: string) {
  const moving = state(s).moving;
  if (moving > s.now && moving > (s.cooldownUntil[slot] ?? 0)) s.cooldownUntil[slot] = moving;
}

export const Orianna: Kit = {
  alias: 'Orianna', priority: ['Q', 'R', 'W', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    Q: { damageType: 'magic', tags: ['AOE'], basis, note: 'Enemies after the first take 70%.' },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'E:pass': { damageType: 'magic', tags: ['AOE'], basis, note: 'The Ball leaves the enemy it sat on and passes through it.' },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'stun', basis },
  },
  // Dissonance and Shockwave need the Ball on the enemy, or the enemy next to Orianna. Protect is left to the player.
  sustainedReady(s, slot) {
    const b = state(s);
    if (slot === 'W' && !reaches(s, DISSONANCE_RADIUS)) return Infinity;
    if (slot === 'R' && !reaches(s, s.dv('R', 'AoERadius'))) return Infinity;
    return b.moving;
  },
  preview(slot, _bonusAS, dv) {
    if (slot === 'Q') return { range: 825, cast: 0 };
    if (slot === 'W') return { range: 0, cast: 0 };
    if (slot === 'E') return { range: 0, cast: 0 };
    if (slot === 'R') return { range: 0, cast: 0.5 };
    void dv;
  },
  ui: {
    area: ['Q', 'W', 'E', 'R'], instant: ['Q', 'W', 'E'],
    params: {
      E: [{ id: 'pass', label: 'The returning Ball passes through the enemy (damage)', type: 'toggle', default: true }],
    },
    hints: {
      AA: 'Attacks on the same target stack Clockwork Windup twice for more on-hit magic damage.',
      Q: 'Moves the Ball to the enemy at 1400 speed and damages on arrival. With the Ball already there it damages at once.',
      W: 'Fires from the Ball once it stops. Damages only with the Ball on the enemy, or with the enemy within 225 units of Orianna while she holds it.',
      E: 'Calls the Ball back to Orianna and shields her on arrival. It damages the enemy it leaves (🎮 OR1); turn that off when the enemy is not on its path. While she holds the Ball she has bonus armor and magic resist.',
      R: 'Fires from the Ball once it stops, after a 0.5 s cast. Damages only with the Ball on the enemy, or with the enemy within 415 units of Orianna while she holds it.',
    },
  },
  notModeled: ['The Ball has two positions: on Orianna or on the primary target. Its leash, a Ball left on the ground and Protect on an ally are not modeled. Dissonance\'s movement speed and Shockwave\'s pull are not modeled.'],
  start(s) { show(s); },
  onEvent(s, ev) {
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !ev.target) return;
    const b = state(s);
    if (b.stacksOn !== ev.target || b.stacksEnd <= s.now) b.stacks = 0;
    s.hit('P', b.stacks ? `Clockwork Windup (${b.stacks})` : 'Clockwork Windup',
      s.calc('P', 'TotalDamage') * (1 + s.dv('P', 'StackMult') * b.stacks) * ev.effectiveness, { target: ev.target });
    if (ev.attack !== undefined) return;
    b.stacksOn = ev.target;
    b.stacks = Math.min(s.dv('P', 'StackCount'), b.stacks + 1);
    const end = b.stacksEnd = s.now + s.dv('P', 'StackDuration');
    s.counter('Clockwork Windup', b.stacks);
    s.at(end, () => {
      if (b.stacksEnd !== end) return;
      b.stacks = 0;
      s.counter('Clockwork Windup', 0);
    }, 'expiry');
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      hold(s, 'Q');
      const t = s.begin('Q Command: Attack', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      s.startCooldown('Q', t);
      // The Ball's state changes with the order: the next action already sees where it is going.
      const d = s.distance;
      const flight = b.on === 'enemy' ? 0 : d / s.spell('Q', 'OrianaIzuna').missile.speed;
      b.on = 'enemy';
      b.moving = t + flight;
      s.at(t, () => {
        s.castDone('Q');
        show(s);
        s.at(t + flight, () => {
          show(s);
          s.targetsHit(a.targets).forEach((target, i) =>
            s.hit('Q', 'Command: Attack', s.calc('Q', i ? 'ReducedDamage' : 'TotalDamage'), { target, launchDistance: flight ? d : 0 }));
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      hold(s, 'W');
      const t = s.begin('W Command: Dissonance', 'W');
      s.spendMana('W');
      s.startCooldown('W', t);
      s.at(t, () => {
        s.castDone('W');
        if (!reaches(s, DISSONANCE_RADIUS)) return s.note('Dissonance: the Ball is on Orianna, out of reach of the enemy');
        for (const target of s.targetsHit(a.targets)) s.hit('W', 'Command: Dissonance', s.calc('W', 'TotalDamage'), { target, cc: s.dv('W', 'SlowAndHasteDuration') });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const b = state(s);
      hold(s, 'E');
      const t = s.begin('E Command: Protect', 'E');
      s.spendMana('E');
      s.startCooldown('E', t);
      const away = b.on === 'enemy';
      const flight = away ? s.distance / s.spell('E', 'OrianaRedact').missile.speed : 0;
      b.on = 'self';
      b.moving = t + flight;
      s.at(t, () => {
        s.castDone('E');
        if (away && a.pass !== false) for (const target of s.targetsHit(a.targets)) s.hit('E:pass', 'Command: Protect', s.calc('E', 'TotalDamageTooltip'), { target });
        show(s);
        s.at(t + flight, () => {
          show(s);
          s.shield(card, 'Command: Protect', s.calc('E', 'TotalShieldTooltip'), { duration: s.dv('E', 'ShieldDuration') });
        });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      hold(s, 'R');
      const t = s.begin('R Command: Shockwave', 'R');
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        if (!reaches(s, s.dv('R', 'AoERadius'))) return s.note('Shockwave: the Ball is on Orianna, out of reach of the enemy');
        for (const target of s.targetsHit(a.targets)) s.hit('R', 'Command: Shockwave', s.calc('R', 'TotalDamage'), { target, cc: s.dv('R', 'StunDuration') });
      });
    },
  },
};
