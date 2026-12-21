// Yunara: Vow of the First Lands on crits, Unleash stacks and Cultivation of Spirit's spreading attacks, Arc of
// Judgment, Kanmei's Steps and the transcended state with Arc of Ruin and Untouchable Shadow.
// Sources, assumptions and open questions: mechanics/champions/Yunara.md.
import type { Sim, Kit } from '../sim.ts';
import { currentHp, type Target } from '../damage.ts';
import { attackTiming } from '../../stats.ts';

const card = 'champion:Yunara';
const basis = 'PBE Yunara and League Wiki Notes, mechanics/champions/Yunara.md';
/** 📖 wiki: with Cultivation of Spirit the windup is 40% shorter; Arc of Judgment's cooldown (10 s) is not in the PBE data. */
const SPIRIT_WINDUP = 0.6;
const ARC_COOLDOWN = 10;
const LINGER_TICK = 0.25;
/** PBE: Untouchable Shadow dashes up to 450 units. */
const SHADOW_DASH = 450;
/** Measured (YU1, YU2): the stack comes 0.03 s after the attack's damage; spread attacks carry on-hits at 30%. */
const STACK_AFTER = 0.03;
const SPREAD_ON_HIT = 0.3;

interface State { stacks: number; stacksEnd: number; spirit: number; transcend: number; steps: number; ruin: boolean }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) {
    const max = s.dv('Q', 'Resource_Max') || 8;
    states.set(s, { stacks: Math.max(0, Math.min(max, Number(s.state[card]?.stacks ?? 0))), stacksEnd: Infinity, spirit: 0, transcend: 0, steps: 0, ruin: false });
  }
  return states.get(s)!;
}
const bonusAs = (s: Sim) => Math.max(0, s.stat('attackSpeed') / s.champion.stats.attackSpeed.base - 1);
/** The casts of both arcs shorten linearly up to 100% bonus attack speed. */
function arcCast(s: Sim, ruin: boolean) {
  const tail = ruin ? '_Empowered' : '';
  const share = Math.min(1, bonusAs(s) * 100 / s.dv('W', 'Cast_Time_Attack_Speed_Cap' + tail));
  return s.dv('W', 'Cast_Time_Base' + tail) - (s.dv('W', 'Cast_Time_Base' + tail) - s.dv('W', 'Cast_Time_Min' + tail)) * share;
}
function unleash(s: Sim, count: number) {
  const b = state(s);
  b.stacks = Math.min(s.dv('Q', 'Resource_Max'), (b.stacksEnd > s.now ? b.stacks : 0) + count);
  b.stacksEnd = s.now + s.dv('Q', 'Resource_Duration');
  s.counter('Unleash', b.stacks);
}
/** Cultivation of Spirit's active: attack speed, more on-hit damage and spreading attacks until `end`. */
function cultivate(s: Sim, end: number) {
  const b = state(s);
  b.spirit = end;
  s.setState(card, 'as', s.dv('Q', 'Attack_Speed'));
  s.buff(card, 'Cultivation of Spirit', true);
  s.at(end, () => {
    if (b.spirit !== end) return;
    b.spirit = 0;
    s.setState(card, 'as', 0);
    s.buff(card, 'Cultivation of Spirit', false);
  }, 'expiry');
}
/** Entering and leaving the transcended state: Arc's remaining cooldown drops by 80%, the dash is ready. */
function refresh(s: Sim) {
  s.cooldownUntil.W = s.now + Math.max(0, (s.cooldownUntil.W ?? 0) - s.now) * (1 - s.dv('R', 'RW_CDR'));
  s.cooldownUntil.E = s.now;
}

export const Yunara: Kit = {
  alias: 'Yunara', priority: ['R', 'Q', 'W', 'AA'],
  // Cultivation of Spirit has no cooldown: it cannot be cast again while its 5 s run.
  rules: { Q: { fixedCooldown: true, needs: Array(8).fill('AA') } },
  cooldownBase: (s, slot, base) => slot === 'W' ? ARC_COOLDOWN : slot === 'Q' ? s.dv('Q', 'Buff_Duration') : base,
  // 📖 wiki: Arc of Ruin's damage is ultimate damage (Malignance, Axiom Arcanist); its cast is not an ultimate cast.
  ultimate: (s, trigger) => trigger.slot === 'R' || (state(s).ruin && trigger.point === 'damage'),
  freeRecast: (s, slot) => (slot === 'W' || slot === 'E') && state(s).transcend > s.now,
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis, note: 'Crits deal 10% (+10% per 100 AP) of their damage again.' },
    'Q:passive': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis, note: 'On-hit damage of every attack.' },
    'Q:onhit': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis, note: 'More on-hit damage while Cultivation of Spirit is active.' },
    'Q:spread': { damageType: 'physical', tags: ['AOE'], onHit: SPREAD_ON_HIT, spell: false, basis, note: 'The attack spreads to nearby enemies for 30% AD with on-hit effects at 30%.' },
    'Q:spreadhit': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis, note: '30% of Cultivation of Spirit\'s own on-hit damage on the spread targets.' },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'W:linger': { damageType: 'magic', tags: ['AOE', 'Periodic'], basis, note: 'The bead at the end of its path: a tick every 0.25 s for 1 s.' },
    'W:execute': { damageType: 'true', tags: ['AOE', 'Periodic'], basis, note: 'Minions only: the lingering bead kills one that six more ticks would kill.' },
    'W:ruin': { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis, note: 'Arc of Ruin: ultimate damage.' },
  },
  // The steps are movement; Cultivation of Spirit needs its eight stacks.
  sustainedReady(s, slot) {
    const b = state(s);
    if (slot === 'Q') return b.spirit > s.now || !(b.stacks >= s.dv('Q', 'Resource_Max') && b.stacksEnd > s.now) ? Infinity : 0;
    return 0;
  },
  preview(slot, bonusAS, dv) {
    if (slot === 'Q') return { cast: 0 };
    if (slot === 'W') return { range: 1150, cast: Number(dv('Cast_Time_Base')) - (Number(dv('Cast_Time_Base')) - Number(dv('Cast_Time_Min'))) * Math.min(1, bonusAS) };
    if (slot === 'E') return { cast: 0 };
    if (slot === 'R') return { cast: 0 };
  },
  ui: {
    area: ['W'], instant: ['Q', 'E', 'R'],
    params: {
      W: [{ id: 'linger', label: 'Ticks of the bead at the end of its path', type: 'number', min: 0, max: 4, step: 1, hint: '0 (the enemy is hit on the way)' }],
    },
    hints: {
      AA: 'Each attack on a champion gives 2 Unleash stacks (8 at most, 6 s) and deals on-hit magic damage.',
      Q: 'Needs 8 Unleash stacks. For 5 s: attack speed, more on-hit damage, a shorter windup, and attacks spread to other enemies. Resets the attack timer.',
      W: 'The cast shortens with bonus attack speed. Transcended: Arc of Ruin, an instant beam.',
      E: 'Movement speed for 1.5 s, more towards a champion. Transcended: a dash that resets the attack timer.',
      R: '15 s: Cultivation of Spirit stays active for free, W and E are replaced and cost nothing.',
    },
  },
  notModeled: ['The fight starts with no Unleash stacks unless "Start the fight pre-stacked" is on. Unleash stacks all run out 6 s after the last attack (in game they decay one by one). A crit\'s bonus damage does not crit again.'],
  actions: {
    AA(s) {
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const active = b.spirit > s.now;
      const tm = attackTiming(s.champion, s.stat('attackSpeed'));
      s.basicAttack({
        windupPercent: active ? tm.windupTime / tm.attackTime * SPIRIT_WINDUP : undefined,
        onImpact(raw) {
          const spirit = b.spirit > s.now;
          // Measured: stacks come just after the hit; none while Cultivation of Spirit is active.
          const gain = s.dv('Q', s.target.champion ? 'Resource_Champion' : 'Resource_Nonchampion');
          if (!spirit && s.rank('Q') > 0) s.at(s.now + STACK_AFTER, () => { if (!(b.spirit > s.now)) unleash(s, gain); });
          if (s.rank('Q') > 0) s.hit('Q:passive', 'Cultivation of Spirit (on-hit)', s.calc('Q', 'Calc_Passive_Damage'));
          if (spirit) {
            s.hit('Q:onhit', 'Cultivation of Spirit (active)', s.calc('Q', 'Calc_Damage'));
            for (const target of s.targets.filter(x => x !== s.target)) {
              // The spread attack deals 250% damage to a minion below 30% of its health.
              const low = target.minion && currentHp(target) < s.calc('Q', 'Calc_Minion_Execute_Threshold') * target.maxHp;
              s.hit('Q:spread', 'Cultivation of Spirit (spread)', raw * s.dv('Q', 'Spread_AD_Ratio') * (low ? s.calc('Q', 'Calc_Minion_Execute_Amp') : 1), { target });
              s.hit('Q:spreadhit', 'Cultivation of Spirit (spread on-hit)', (s.calc('Q', 'Calc_Passive_Damage') + s.calc('Q', 'Calc_Damage')) * SPREAD_ON_HIT, { target });
            }
          }
          // Vow of the First Lands: a share of the crit's whole damage.
          const vow = s.critChance() * s.stat('ad') * s.stat('critDamage') * s.calc('P', 'Calc_Damage_Amp');
          if (vow > 0) s.hit('P', 'Vow of the First Lands', vow);
        },
      });
    },
    Q(s) {
      if (!s.learned('Q')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const t = s.begin('Q Cultivation of Spirit', 'Q', Infinity, () => {
        if (b.spirit > s.now) return 'Q: Cultivation of Spirit is already active';
        if (b.stacks < s.dv('Q', 'Resource_Max') || b.stacksEnd <= s.now) return 'Q: needs 8 Unleash stacks';
      });
      s.spendMana('Q');
      s.startCooldown('Q', t);
      s.castDone('Q');
      b.stacks = 0;
      s.counter('Unleash', 0);
      // Trait_AttackReset.
      s.nextAttackAt = Math.min(s.nextAttackAt, t);
      cultivate(s, t + s.dv('Q', 'Buff_Duration'));
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const ruin = b.transcend > s.now;
      const t = s.begin(ruin ? 'W Arc of Ruin' : 'W Arc of Judgment', 'W', s.spell('W').castRange[s.rank('W')]);
      if (!ruin) s.spendMana('W');
      const release = s.busyUntil = t + arcCast(s, ruin);
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const targets = s.targetsHit(a.targets);
        if (ruin) {
          b.ruin = true;
          try {
            for (const target of targets) s.hit('W:ruin', 'Arc of Ruin', s.calc('R', 'Calc_RW_Damage'), { target, cc: s.dv('R', 'RW_Slow_Duration') });
          } finally { b.ruin = false; }
          return;
        }
        const d = s.distance;
        const landed = release + d / s.spell('W').missile.speed;
        // Minions take a share of the arc that grows with Yunara's level (Calc_Minion_Damage_Mod).
        const mod = (target: Target) => target.minion ? s.calc('W', 'Calc_Minion_Damage_Mod') : 1;
        s.at(landed, () => { for (const target of targets) s.hit('W', 'Arc of Judgment', s.calc('W', 'Calc_Damage_Initial') * mod(target), { target, cc: s.dv('W', 'Slow_Duration'), launchDistance: d }); });
        const ticks = Math.max(0, Math.min(Math.round(s.dv('W', 'Linger_Duration') / LINGER_TICK), Math.round(Number(a.linger ?? 0))));
        for (let i = 1; i <= ticks; i++) {
          s.at(landed + i * LINGER_TICK, () => {
            for (const target of targets) {
              const tick = s.hit('W:linger', 'Arc of Judgment (linger)', s.calc('W', 'Calc_Damage_Per_Second') * LINGER_TICK * mod(target), { target });
              // The lingering bead kills a minion that six more of its ticks would kill.
              const left = target.minion ? currentHp(target) : 0;
              if (left > 0 && left <= tick.final * s.dv('W', 'Minion_Execute_Tick_Count') + 1e-9) s.hit('W:execute', 'Arc of Judgment (execute)', left + target.shield, { target });
            }
          });
        }
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const shadow = b.transcend > s.now;
      const t = s.begin(shadow ? 'E Untouchable Shadow' : 'E Kanmei\'s Steps', 'E');
      if (!shadow) s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      if (shadow) {
        // The dash resets the attack timer when it ends.
        s.nextAttackAt = s.busyUntil = t + SHADOW_DASH / s.dv('R', 'RE_Dash_Speed');
        return;
      }
      const end = b.steps = t + s.dv('E', 'Buff_Duration');
      s.setState(card, 'ms', s.dv('E', 'Move_Speed') * (s.target.champion ? s.dv('E', 'Move_Speed_Modifier') : 1));
      s.buff(card, 'Kanmei\'s Steps', true);
      s.at(end, () => {
        if (b.steps !== end) return;
        s.setState(card, 'ms', 0);
        s.buff(card, 'Kanmei\'s Steps', false);
      }, 'expiry');
    },
    R(s) {
      if (!s.learned('R')) return;
      const b = state(s);
      const t = s.begin('R Transcend One\'s Self', 'R');
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      const end = b.transcend = t + s.dv('R', 'Buff_Duration');
      // 📖 wiki: an attack reset only if Cultivation of Spirit was not active yet.
      if (!(b.spirit > s.now)) s.nextAttackAt = Math.min(s.nextAttackAt, t);
      cultivate(s, end);
      refresh(s);
      s.buff(card, 'Transcend One\'s Self', true);
      s.at(end, () => {
        if (b.transcend !== end) return;
        b.transcend = 0;
        refresh(s);
        s.buff(card, 'Transcend One\'s Self', false);
      }, 'expiry');
    },
  },
};
