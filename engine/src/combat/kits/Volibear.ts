// Volibear: The Relentless Storm stacks and Lightning Claws, the Thundering Smash attack, Frenzied Maul with its
// Wound, the delayed Sky Splitter and Stormbringer's leap with bonus health.
// Sources, assumptions and open questions: mechanics/champions/Volibear.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { critMultiplier } from '../damage.ts';

const card = 'champion:Volibear';
const basis = 'PBE Volibear and League Wiki Notes, mechanics/champions/Volibear.md';
/** 📖 wiki: the smash winds up for 0.4 s, 0.1 s less per 100% bonus attack speed (the floor is assumed). */
const SMASH = { windup: 0.4, perBonusAs: 0.1, floor: 0.1 };
/** 📖 wiki: the bolt strikes 2 s after the cast; the leap takes 1 s at any distance. */
const SPLITTER_DELAY = 2;
const LEAP = 1;

interface State { stacks: number; stacksEnd: number; wounds: Map<Target, number>; storm: number; rush: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { stacks: Math.max(0, Math.min(5, Number(s.state[card]?.stacks ?? 0))), stacksEnd: Infinity, wounds: new Map(), storm: 0, rush: 0 });
  return states.get(s)!;
}
const maxStacks = (s: Sim) => s.dv('P', 'BounceCounterMax');
const clawsReady = (s: Sim) => state(s).stacks >= maxStacks(s) && state(s).stacksEnd > s.now;
/** Lightning Claws from one struck enemy: that enemy and up to four more. */
function claws(s: Sim, from: Target, effectiveness = 1) {
  const others = s.targets.filter(x => x !== from).slice(0, maxStacks(s) - 1);
  for (const target of [from, ...others]) s.hit('P', 'Lightning Claws', s.calc('P', 'ChainLightningDamage') * effectiveness, { target });
}
/** Statikk Shiv's spark reaches 4 enemies (7 at later levels: the lowest count is used). */
const SHIV = { item: 3087, targets: 4 };

/** The Relentless Storm: a stack per attack or ability hit, 6 s, refreshed by each. */
function stack(s: Sim) {
  const b = state(s);
  b.stacks = Math.min(maxStacks(s), b.stacks + 1);
  const end = b.stacksEnd = s.now + s.dv('P', 'BuffDuration');
  s.setState(card, 'stacks', b.stacks);
  s.buff(card, 'Lightning Claws', b.stacks >= maxStacks(s));
  s.at(end, () => {
    if (b.stacksEnd !== end) return;
    b.stacks = 0;
    s.setState(card, 'stacks', 0);
    s.buff(card, 'Lightning Claws', false);
  }, 'expiry');
}

export const Volibear: Kit = {
  alias: 'Volibear', priority: ['R', 'E', 'Q', 'W', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis, note: 'Lightning Claws at five stacks: chains to up to four more enemies.' },
    Q: { damageType: 'physical', tags: ['BasicAttack'], cc: 'stun', basis, note: 'The empowered attack: the bonus part cannot crit.' },
    W: { damageType: 'physical', onHit: 1, onAttack: true, basis, note: 'Applies on-hit and on-attack effects. A Wounded target takes more and heals Volibear.' },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    R: { damageType: 'physical', tags: ['AOE'], cc: 'slow', basis },
  },
  start(s) {
    const b = state(s);
    if (b.stacks) { b.stacks--; stack(s); }
  },
  onEvent(s, ev) {
    // 🎮 VO3: Statikk Shiv's bounces apply on-hit effects, so every enemy the spark jumps to calls its own Lightning
    // Claws, and each of those chains strikes all the enemies again.
    if (ev.point === 'energized' && clawsReady(s) && (s.input.items ?? []).includes(SHIV.item)) {
      const struck = ev.target ?? s.target;
      const bounces = s.targets.filter(x => x !== struck).slice(0, SHIV.targets - 1);
      for (const target of bounces) claws(s, target);
      return;
    }
    if (ev.point !== 'hit' || !ev.target) return;
    // Claws that were ready before this hit strike with it.
    if (clawsReady(s)) claws(s, ev.target, ev.effectiveness);
    stack(s);
  },
  preview(slot) {
    if (slot === 'Q') return { range: 150 + 25, cast: SMASH.windup };
    if (slot === 'W') return { range: 325, cast: 0.25 };
    if (slot === 'E') return { range: 1200, cast: 0 };
    if (slot === 'R') return { range: 700, cast: LEAP };
  },
  ui: {
    area: ['E', 'R'], instant: ['E'],
    params: {
      E: [{ id: 'shield', label: 'Volibear stands in the strike (shield)', type: 'toggle', default: true }],
      R: [{ id: 'center', label: 'The enemy is in the centre (damage)', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'The empowered attack: resets the attack timer, deals bonus damage and stuns for 1 s. Bonus movement speed for 4 s, doubled towards a champion. The cooldown starts when the attack lands.',
      W: 'Applies on-hit effects and Wounds for 8 s. On a Wounded target it deals more and heals.',
      E: 'Strikes 2 s after the cast. No cast time.',
      R: 'A 1 s leap: damage in the centre, bonus health and 50 attack range for 12 s.',
    },
  },
  notModeled: ['Thundering Smash is used on the first attack that can reach: the smash is not lost when its 4 s run out. Statikk Shiv\'s spark calls Lightning Claws from every enemy it jumps to, but its own damage to those enemies is not modeled. Sky Splitter\'s damage cap on monsters and Stormbringer\'s turret disable are not modeled.'],
  actions: {
    Q(s) {
      if (!s.learned('Q')) return;
      const b = state(s);
      const range = s.stat('attackRange') + s.dv('Q', 'BonusRange');
      // The cast itself needs no range: Volibear runs at the enemy with the bonus speed, doubled towards a champion.
      const t = s.begin('Q Thundering Smash', 'Q');
      const rush = b.rush = t + s.dv('Q', 'Duration');
      const calm = () => { if (b.rush === rush) { b.rush = 0; s.setState(card, 'ms', 0); s.buff(card, 'Thundering Smash', false); } };
      s.setState(card, 'ms', s.dv('Q', s.target.champion ? 'MaxSpeed' : 'MinSpeed'));
      s.buff(card, 'Thundering Smash', true);
      s.at(rush, calm, 'expiry');
      s.spendMana('Q');
      s.castDone('Q');
      const as = s.stat('attackSpeed');
      const bonus = Math.max(0, as / s.champion.stats.attackSpeed.base - 1);
      const windup = Math.max(SMASH.floor, SMASH.windup - SMASH.perBonusAs * bonus);
      s.nextAttackAt = t;
      s.basicAttack({
        withinCast: true, range, label: 'Q Thundering Smash', windupPercent: Math.min(0.9, windup * as),
        replaceDamage(ad, launchDistance) {
          s.applyCC('stun', s.dv('Q', 'StunDuration'));
          const raw = ad * critMultiplier(s.stat('critChance'), s.stat('critDamage'), s.crit) + s.calc('Q', 'CalculatedDamage') - ad;
          s.damage({ key: card + ':Q', slot: 'Q', label: 'Thundering Smash', type: 'physical', raw, launchDistance, tags: ['BasicAttack', 'ActiveSpell'] });
        },
        // 📖 wiki: the smash does not put the basic attack on cooldown.
        // 🎮 VO1: the cooldown starts when the smash lands.
        onImpact() { s.nextAttackAt = Math.min(s.nextAttackAt, s.now); s.startCooldown('Q', s.now); },
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const b = state(s);
      const t = s.begin('W Frenzied Maul', 'W', s.spell('W').castRange[s.rank('W')] + (b.storm > s.now ? 25 : 0));
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').spellCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const target = s.target;
        const wounded = (b.wounds.get(target) ?? 0) > s.now;
        if (wounded && target.champion) s.heal(card, 'Frenzied Maul', s.dv('W', 'BaseHeal') + s.dv('W', 'HealPercent') * (s.stat('hp') - s.hp));
        b.wounds.set(target, s.now + s.dv('W', 'MarkDuration'));
        s.hit('W', wounded ? 'Frenzied Maul (Wounded)' : 'Frenzied Maul', s.calc('W', wounded ? 'EmpoweredDamage' : 'TotalDamage'), { target });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Sky Splitter', 'E', s.spell('E').castRange[s.rank('E')]);
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      s.at(t + SPLITTER_DELAY, () => {
        for (const target of s.targetsHit(a.targets)) {
          // 📖 wiki: the bolt's damage is capped against non-champions. Applied to minions only: monsters are not capped here yet.
          const raw = s.calc('E', 'CalculatedDamage') + s.dv('E', 'PercentDamage') * target.maxHp;
          s.hit('E', 'Sky Splitter', target.minion ? Math.min(raw, s.calc('E', 'MonsterDamageCap')) : raw, { target, cc: s.dv('E', 'SlowDuration') });
        }
        stack(s);
        if (a.shield !== false) s.shield(card, 'Sky Splitter', s.calc('E', 'ShieldValue'), { duration: s.dv('E', 'ShieldDuration') });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const b = state(s);
      const t = s.begin('R Stormbringer', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      // 📖 wiki: the bonuses come with the cast.
      const end = b.storm = t + s.dv('R', 'TransformDuration');
      s.setState(card, 'hp', s.calc('R', 'HealthCalc'));
      s.setState(card, 'range', s.dv('R', 'BonusAttackRange'));
      s.buff(card, 'Stormbringer', true);
      s.at(end, () => {
        if (b.storm !== end) return;
        s.setState(card, 'hp', 0);
        s.setState(card, 'range', 0);
        s.buff(card, 'Stormbringer', false);
      }, 'expiry');
      const land = s.busyUntil = t + LEAP;
      s.nextAttackAt = Math.max(s.nextAttackAt, land);
      s.at(land, () => {
        for (const target of s.targetsHit(a.targets)) {
          if (a.center === false) s.applyCC('slow', s.dv('R', 'SlowDuration'), target);
          else s.hit('R', 'Stormbringer', s.calc('R', 'SweetSpotDamageTooltip'), { target, cc: s.dv('R', 'SlowDuration') });
        }
        stack(s);
      });
    },
  },
};
