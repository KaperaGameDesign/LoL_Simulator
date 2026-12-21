// Kindred: Marks of the Kindred, Dance of Arrows with its attack reset, Wolf's own attacks and the Mounting Dread pounce.
// Sources, measurements, assumptions and open questions: mechanics/champions/Kindred.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp } from '../damage.ts';

const card = 'champion:Kindred';
const basis = 'PBE Kindred, League Wiki Notes and KI1, mechanics/champions/Kindred.md';
/** 📖 wiki: 300 to 400 units. The middle is used. */
const DASH = 340;
/** PBE: cast time of the missile subspell. A recording read 0.368 s (KI2), but the data is trusted over that reading. */
const ARROW_DELAY = 0.25;
/** 🎮 KI1: Wolf's first bite after the cast, and his attack time with no bonus attack speed. */
const WOLF_FIRST = 0.63;
const WOLF_ATTACK = 1.8;
/** 📖 wiki: three attacks trigger the pounce. PBE StacksToProc is 4. */
const DREAD_ATTACKS = 3;
/** 📖 wiki: cap of Wolf's health damage against monsters, flat and per Mark. */
const WOLF_MONSTER_CAP = [112.5, 15];

interface State { wolf: number; dance: number; dread: Map<Target, { stacks: number; end: number }> }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { wolf: 0, dance: 0, dread: new Map() });
  return states.get(s)!;
}
const marks = (s: Sim) => Math.max(0, Number(s.state[card]?.marks ?? 4));

function wolfBite(s: Sim) {
  const target = s.target;
  const n = marks(s);
  const flat = s.calc('W', 'BaseWolfDamage');
  const health = (s.dv('W', 'CloneBasePercentDamage') + s.dv('W', 'ClonePercentDamagePerBounty') * n) * currentHp(target);
  // The 165% and the cap are for monsters: a lane minion takes Wolf's bites like a champion.
  if (target.champion || target.minion) return s.hit('W', "Wolf's Frenzy", flat + health, { target });
  const more = 1 + s.dv('W', 'MonsterBonusDmg');
  s.hit('W', "Wolf's Frenzy", flat * more + Math.min(health * more, WOLF_MONSTER_CAP[0] + WOLF_MONSTER_CAP[1] * n), { target });
}

export const Kindred: Kit = {
  alias: 'Kindred', priority: ['W', 'E', 'Q', 'AA'],
  hits: {
    Q: { damageType: 'physical', tags: ['AOE'], basis, note: 'One arrow per enemy. It applies no on-hit effects and adds no Mounting Dread stack.' },
    W: { damageType: 'magic', tags: ['AOE'], basis, note: 'Wolf attacks on his own timer.' },
    'E:pounce': { damageType: 'physical', basis },
  },
  // 📖 wiki Notes: haste applies only to the cooldown left after the zone ends.
  cooldownBase: (s, slot, base) => slot === 'W' ? base + s.dv('W', 'ZoneDuration') * s.haste('W') / 100 : base,
  preview(slot) {
    if (slot === 'Q') return { range: 500, cast: 0 };
    if (slot === 'W') return { range: 500, cast: 0 };
    if (slot === 'E') return { range: 500, cast: 0.25 };
    if (slot === 'R') return { range: 0, cast: 0.25 };
  },
  ui: {
    area: ['Q'], instant: ['W'],
    params: {
      Q: [{ id: 'dash', label: 'Dash direction', type: 'select', options: [
        { value: 'side', label: 'Sideways (distance kept)' }, { value: 'toward', label: 'Toward the enemy' }, { value: 'away', label: 'Away from the enemy' },
      ], hint: 'Sideways' }],
    },
    hints: {
      Q: 'Resets the attack timer. Each enemy takes one arrow. Inside Wolf\'s Frenzy the cooldown is a few seconds.',
      W: 'Wolf attacks the target on his own for 8.5 s. Casting it cuts the cooldown of Dance of Arrows.',
      E: 'The third basic attack on the marked target makes Wolf pounce. Arrows from Q do not count.',
      R: 'Heals Kindred when the zone ends after 4 s.',
    },
  },
  notModeled: ["Hunter's Vigor healing, the health floor of Lamb's Respite and Wolf's Frenzy ending when Lamb leaves the zone are not modeled. Wolf always attacks the primary target."],
  onEvent(s, ev) {
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !ev.target || ev.attack !== undefined) return;
    const b = state(s);
    const target = ev.target;
    const dread = b.dread.get(target);
    if (!dread || dread.end <= s.now) return;
    dread.stacks++;
    dread.end = s.now + s.dv('E', 'TotalDuration');
    if (dread.stacks < DREAD_ATTACKS) return;
    b.dread.delete(target);
    if (target === s.target) s.buff(card, 'Mounting Dread', false);
    // The crit scaling of both parts is in the PBE formulas. Marks are added by hand.
    const share = s.dv('E', 'BasePercentDamage');
    const percent = s.calc('E', 'PercentBiteDamage') * (share + s.dv('P', 'EDamagePerMark') / 100 * marks(s)) / share;
    const missing = percent * (target.maxHp - currentHp(target));
    s.hit('E:pounce', 'Mounting Dread · pounce', s.calc('E', 'BaseBiteDamage') + (target.champion ? missing : Math.min(missing, s.dv('E', 'MonsterCap'))), { target });
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Dance of Arrows', 'Q', s.stat('attackRange'));
      const b = state(s);
      s.spendMana('Q');
      s.startCooldown('Q', t);
      // 📖 wiki: inside Wolf's Frenzy the cooldown is a static value.
      if (b.wolf > t) s.cooldownUntil.Q = Math.min(s.cooldownUntil.Q, t + s.dv('Q', 'CDNewValue'));
      s.castDone('Q');
      const land = t + DASH / (s.dv('Q', 'DashSpeed') + s.stat('moveSpeed'));
      if (!s.concurrent) s.busyUntil = land;
      s.nextAttackAt = Math.min(s.nextAttackAt, land);
      const length = a.dash === 'toward' ? Math.min(DASH, Math.max(0, s.distance - 100)) : a.dash === 'away' ? -DASH : 0;
      s.at(land, () => s.moved('dash', card, length, true));
      const end = b.dance = t + s.dv('Q', 'BaseASDuration');
      s.setState(card, 'dance', true);
      s.buff(card, 'Dance of Arrows', true);
      s.at(end, () => {
        if (b.dance !== end) return;
        s.setState(card, 'dance', false);
        s.buff(card, 'Dance of Arrows', false);
      }, 'expiry');
      s.at(t + ARROW_DELAY, () => {
        const d = s.distance;
        s.at(s.now + d / s.spell('Q', 'KindredQMissile').missile.speed, () => {
          for (const target of s.targetsHit(Math.min(3, a.targets ?? 1))) s.hit('Q', 'Dance of Arrows', s.calc('Q', 'TotalDamage'), { target, launchDistance: d });
        });
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin("W Wolf's Frenzy", 'W');
      const b = state(s);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      if (s.rank('Q') && s.cooldownUntil.Q > t) s.cooldownUntil.Q = Math.min(s.cooldownUntil.Q, t + s.dv('Q', 'CDNewValue'));
      const end = b.wolf = t + s.dv('W', 'ZoneDuration');
      s.buff(card, "Wolf's Frenzy", true);
      s.at(end, () => { if (b.wolf === end) s.buff(card, "Wolf's Frenzy", false); }, 'expiry');
      const bite = (): void => {
        if (b.wolf !== end) return;
        wolfBite(s);
        // 📖 wiki: Wolf gets a quarter of Lamb's bonus attack speed.
        const next = s.now + WOLF_ATTACK / (1 + s.dv('W', 'LambToWolfAttackSpeedConversionPercent') * (s.sheet.bonus.attackSpeed ?? 0));
        if (next <= end + 1e-9) s.at(next, bite);
      };
      s.at(t + WOLF_FIRST, bite);
    },
    E(s) {
      if (!s.learned('E')) return;
      const t = s.begin('E Mounting Dread', 'E', s.stat('attackRange'));
      const b = state(s);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').spellCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const target = s.target;
        s.applyCC('slow', s.dv('E', 'SlowDuration'), target);
        const mark = { stacks: 0, end: release + s.dv('E', 'TotalDuration') };
        b.dread.set(target, mark);
        s.buff(card, 'Mounting Dread', true);
        const check = (): void => {
          if (b.dread.get(target) !== mark) return;
          if (mark.end > s.now + 1e-6) return s.at(mark.end, check, 'expiry');
          b.dread.delete(target);
          s.buff(card, 'Mounting Dread', false);
        };
        s.at(mark.end, check, 'expiry');
      });
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin("R Lamb's Respite", 'R');
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
      });
      s.at(t + s.dv('R', 'BuffDuration'), () => s.heal(card, "Lamb's Respite", s.dv('R', 'HealFlat')));
    },
  },
};
