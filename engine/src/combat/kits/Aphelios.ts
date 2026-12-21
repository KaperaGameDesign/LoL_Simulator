// Aphelios: five weapons with their own attacks and Q abilities, 50 Moonlight each, the main and off-hand pair, the
// weapon queue (its order is set before the fight) and Moonlight Vigil.
// Sources, assumptions and open questions: mechanics/champions/Aphelios.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { critMultiplier } from '../damage.ts';

const card = 'champion:Aphelios';
const basis = 'PBE Aphelios (weapon spells from the raw data) and League Wiki Notes, mechanics/champions/Aphelios.md';
export const WEAPONS = ['Calibrum', 'Severum', 'Gravitum', 'Infernum', 'Crescendum'] as const;
type Weapon = (typeof WEAPONS)[number];

/** PBE: the weapon abilities improve at levels 3, 5, 7, 9, 11 and 13. `[at level 1, per step]`. */
const steps = (s: Sim) => Math.min(6, Math.floor((s.sheet.level - 1) / 2));
const byLevel = (s: Sim, [first, perStep]: readonly [number, number]) => first + perStep * steps(s);
const AMMO = { full: 50, ability: 10, assemble: 1, abilityAfter: 1.5 };
// Cast times and hit times below are measured (AP2, AP4, 2026-12-14).
const MOONSHOT = { cd: [10, -1 / 3], cast: 0.4, range: 1450, speed: 1850, base: [80, 15], bonusAd: [0.42, 0.03], ap: 1, mark: 4.5, markBase: 15, markBonusAd: 0.15, markRange: 1800 } as const;
const ONSLAUGHT = { cd: [10, -1 / 3], duration: 1.75, first: 0.5, last: 1.7, attacks: 6, perBonusAs: 1 / 3, ad: [0.2, 0.035], onHit: 0.25, range: 410 } as const;
const ECLIPSE = { cd: [12, -1 / 3], cast: 0.3, base: [50, 15], bonusAd: [0.32, 0.03], ap: 0.7, root: 1, slow: 2.5 } as const;
const DUSKWAVE = { cd: [8, -0.5], cast: 0.4, wave: 0.15, range: 650, base: [20, 15], bonusAd: [0.15, 0.01], ap: 0.7, volley: 0.25 } as const;
const SENTRY = { cd: [9, -0.5], cast: 0.25, range: 475, active: 4.35, base: [35, 15], bonusAd: [0.34, 0.03], ap: 0.5, perAttackSpeed: 1.106 } as const;
/** Basic attacks: Calibrum +100 range, Infernum 110% AD, Severum strikes at once. */
const ATTACK: Record<Weapon, { missile: number; range?: number; mult?: number; windup?: number }> = {
  Calibrum: { missile: 3000, range: 100 }, Severum: { missile: 0 }, Gravitum: { missile: 1500 },
  Infernum: { missile: 1700, mult: 1.1 }, Crescendum: { missile: 3300, windup: 0.1333 },
};
/** Crescendum: the blade waits 0.2 s and flies back at 600 (+750 per 100% bonus attack speed); chakrams last 5 s. */
const CHAKRAM = { spread: 0.333, linger: 0.28, back: 600, backPerBonusAs: 750, duration: 5, max: 20, first: 0.16, less: 0.015, least: 0.05 };
/** Moonlight Vigil: the blast comes 65 units early (its radius); the main weapon attacks each champion hit 0.3 s later. */
const VIGIL_FOLLOW = 0.3;
const VIGIL_RADIUS = 65;

interface Mark { until: number; count: number; bonus: number }
interface State {
  queue: Weapon[]; ammo: Record<Weapon, number>; ready: Partial<Record<Weapon, number>>;
  marks: Map<Target, Mark>; slowed: Map<Target, number>; chakrams: number; chakramsEnd: number;
  /** When a mark that is already on its way lands on the main target. */
  markAt: number;
  /** When a Gravitum attack that is already in the air lands. */
  slowAt: number;
}
const states = new WeakMap<Sim, State>();
/** The order from the card's five controls (1–5 = the weapon list); repeats fall out and missing weapons follow. */
export function weaponOrder(picks: unknown[]): Weapon[] {
  const out: Weapon[] = [];
  for (const pick of picks) {
    const weapon = WEAPONS[Math.round(Number(pick)) - 1];
    if (weapon && !out.includes(weapon)) out.push(weapon);
  }
  for (const weapon of WEAPONS) if (!out.includes(weapon)) out.push(weapon);
  return out;
}
function state(s: Sim) {
  if (!states.has(s)) {
    const c = s.state[card] ?? {};
    states.set(s, {
      queue: weaponOrder([c.w1, c.w2, c.w3, c.w4, c.w5]),
      ammo: { Calibrum: AMMO.full, Severum: AMMO.full, Gravitum: AMMO.full, Infernum: AMMO.full, Crescendum: AMMO.full },
      ready: {}, marks: new Map(), slowed: new Map(), chakrams: 0, chakramsEnd: 0, markAt: 0, slowAt: 0,
    });
  }
  return states.get(s)!;
}
const main = (s: Sim) => state(s).queue[0];
const off = (s: Sim) => state(s).queue[1];
const bonusAs = (s: Sim) => Math.max(0, s.stat('attackSpeed') / s.champion.stats.attackSpeed.base - 1);
const bonusAd = (s: Sim) => s.sheet.bonus.ad ?? 0;
const crit = (s: Sim) => critMultiplier(s.stat('critChance'), s.stat('critDamage'), s.crit);
const scaling = (s: Sim, q: { base: readonly [number, number]; bonusAd: readonly [number, number]; ap: number }) =>
  byLevel(s, q.base) + byLevel(s, q.bonusAd) * bonusAd(s) + q.ap * s.stat('ap');

function show(s: Sim) {
  const b = state(s);
  for (const weapon of WEAPONS) s.buff(card, `Main: ${weapon}`, weapon === b.queue[0]);
  s.counter('Moonlight (main)', b.ammo[b.queue[0]]);
  // Each weapon keeps its own ability cooldown.
  const ready = b.ready[b.queue[0]];
  if (ready === undefined) delete s.cooldownUntil.Q; else s.cooldownUntil.Q = ready;
}
/** Moonlight of the main weapon; an empty weapon goes to the end of the queue and the next one takes 1 s to arrive. */
function spend(s: Sim, amount: number) {
  const b = state(s);
  const weapon = b.queue[0];
  b.ammo[weapon] = Math.max(0, b.ammo[weapon] - amount);
  s.counter('Moonlight (main)', b.ammo[weapon]);
  if (b.ammo[weapon] > 0) return;
  b.ammo[weapon] = AMMO.full;
  b.queue.splice(0, 1, ...b.queue.splice(2, 1));
  b.queue.push(weapon);
  const next = b.queue[0];
  s.nextAttackAt = Math.max(s.nextAttackAt, s.now + AMMO.assemble);
  b.ready[next] = Math.max(b.ready[next] ?? 0, s.now + AMMO.abilityAfter);
  s.note(`${weapon} is empty: ${next} arrives`);
  show(s);
}
function chakrams(s: Sim) {
  const b = state(s);
  return b.chakramsEnd > s.now ? b.chakrams : 0;
}
function addChakrams(s: Sim, count: number) {
  const b = state(s);
  b.chakrams = Math.min(CHAKRAM.max, chakrams(s) + count);
  b.chakramsEnd = s.now + CHAKRAM.duration;
  s.counter('Chakrams', b.chakrams);
  const end = b.chakramsEnd;
  s.at(end, () => { if (b.chakramsEnd === end) s.counter('Chakrams', 0); }, 'expiry');
}
/** A Crescendum attack: each chakram strikes after the blade, 16% AD for the first, 1.5% less for each next one, 5% at least. */
function chakramStrikes(s: Sim, target: Target) {
  const count = chakrams(s);
  for (let i = 0; i < count; i++) {
    s.at(s.now + CHAKRAM.spread * (i + 1) / count, () => s.hit('P:chakram', 'Chakram', Math.max(CHAKRAM.least, CHAKRAM.first - CHAKRAM.less * i) * s.stat('ad'), { target }));
  }
}
function mark(s: Sim, target: Target, bonus = 0) {
  const b = state(s);
  const old = b.marks.get(target);
  const live = old && old.until > s.now ? old : { until: 0, count: 0, bonus: 0 };
  b.marks.set(target, { until: s.now + MOONSHOT.mark, count: live.count + 1, bonus: live.bonus + bonus });
  if (target === s.targets[0]) s.buff(card, 'Calibrum mark on the target', true);
}
/**
 * What a weapon adds to a hit it dealt: Severum heals, Gravitum slows, Infernum splashes, and from abilities Calibrum
 * marks and Crescendum gives a chakram.
 */
function weaponEffect(s: Sim, weapon: Weapon, target: Target, dealt: { raw: number; final: number }, ability: boolean) {
  const b = state(s);
  if (weapon === 'Severum') {
    // PBE: 2–8% of the damage by level, 2.5 times that from abilities.
    const share = (0.02 + 0.06 * (s.sheet.level - 1) / 17) * (ability ? 2.5 : 1);
    s.heal(card, 'Severum', dealt.final * share);
  } else if (weapon === 'Gravitum') {
    b.slowed.set(target, s.now + ECLIPSE.slow);
    s.applyCC('slow', ECLIPSE.slow, target);
  } else if (weapon === 'Infernum') {
    const share = s.sheet.level >= 9 ? 1 : 0.75;
    // 📖 wiki: minions behind the target take 23% of the damage, 30% from level 9.
    const minionShare = s.sheet.level >= 9 ? 0.3 : 0.23;
    for (const other of s.targets.filter(x => x !== target)) s.hit('P:flame', 'Infernum (splash)', dealt.raw * (other.minion ? minionShare : share), { target: other });
  } else if (weapon === 'Calibrum' && ability) {
    mark(s, target);
  } else if (weapon === 'Crescendum' && ability) {
    addChakrams(s, 1);
  }
}
/** A hit of an ability made with a weapon: the damage and the weapon's own effect. */
function strike(s: Sim, id: string, label: string, weapon: Weapon, raw: number, target: Target, cc?: number) {
  const dealt = s.hit(id, `${label} (${weapon})`, raw, { target, cc });
  weaponEffect(s, weapon, target, dealt, true);
}
const cooldowns: Record<Weapon, readonly [number, number]> = {
  Calibrum: MOONSHOT.cd, Severum: ONSLAUGHT.cd, Gravitum: ECLIPSE.cd, Infernum: DUSKWAVE.cd, Crescendum: SENTRY.cd,
};
const NAMES: Record<Weapon, string> = { Calibrum: 'Moonshot', Severum: 'Onslaught', Gravitum: 'Binding Eclipse', Infernum: 'Duskwave', Crescendum: 'Sentry' };
const slowedNow = (s: Sim) => s.targets.filter(x => (state(s).slowed.get(x) ?? 0) > s.now);

export const Aphelios: Kit = {
  alias: 'Aphelios', priority: ['Q', 'R', 'AA'],
  // The skill points go into stats (the card's controls): Q exists from level 2, Phase always, the ultimate by level.
  rankCap: (slot, level) => slot === 'R' ? undefined : slot === 'Q' ? (level >= 2 ? 1 : 0) : slot === 'W' ? 1 : 0,
  rules: { W: { fixedCooldown: true } },
  noAction: ['E'],
  cooldownBase: (s, slot, base) => slot === 'Q' ? byLevel(s, cooldowns[main(s)]) : base,
  hits: {
    'P:mark': { damageType: 'physical', tags: ['Proc'], spell: false, basis, note: 'An attack on a Calibrum mark: 15 (+15% bonus AD) per mark.' },
    'P:chakram': { damageType: 'physical', tags: ['Proc'], spell: false, basis, note: 'Crescendum: each chakram strikes within 0.33 s of the attack.' },
    'P:flame': { damageType: 'physical', tags: ['AOE'], spell: false, basis, note: 'Infernum splashes behind the target: 75% of the damage, 100% from level 9.' },
    'Q:moonshot': { damageType: 'physical', basis, note: 'Calibrum: marks the enemy for 4.5 s.' },
    'Q:onslaught': { damageType: 'physical', tags: ['BasicAttack'], onHit: ONSLAUGHT.onHit, basis, note: 'Severum: 6 strikes (+2 per 100% bonus attack speed) alternating with the off-hand weapon, the first one with both; on-hit effects at 25%.' },
    'Q:eclipse': { damageType: 'magic', tags: ['AOE'], cc: 'root', basis, note: 'Gravitum: roots every enemy it has slowed.' },
    'Q:duskwave': { damageType: 'physical', tags: ['AOE'], basis, note: 'Infernum: the wave.' },
    'Q:volley': { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, basis, note: 'Infernum: an off-hand attack on every enemy the wave hit.' },
    'Q:sentry': { damageType: 'physical', basis, note: 'Crescendum: the sentry attacks with the off-hand weapon for 4 s.' },
    R: { damageType: 'physical', tags: ['AOE'], basis },
    'R:attack': { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, cc: 'root', basis, note: 'The main weapon attacks each champion hit; its crit adds only 30% of the crit bonus.' },
  },
  // Phase is a choice; Binding Eclipse needs an enemy slowed by Gravitum.
  sustainedReady: (s, slot) => (slot === 'Q' && main(s) === 'Gravitum' && !slowedNow(s).length) ? Infinity : 0,
  preview(slot) {
    if (slot === 'Q') return { range: MOONSHOT.range, cast: MOONSHOT.cast };
    if (slot === 'W') return { cast: 0 };
    if (slot === 'R') return { range: 1300, cast: 0.5 };
  },
  ui: {
    area: ['R'], instant: ['W'],
    hints: {
      AA: 'The main weapon attacks and spends 1 Moonlight of 50. An attack on a Calibrum mark fires the off-hand weapon and adds the mark\'s damage.',
      Q: 'The main weapon\'s ability: 10 Moonlight and 60 mana. Each weapon has its own cooldown.',
      W: 'Phase: swaps the main and off-hand weapons.',
      R: 'The blast, then an attack of the main weapon on each champion hit with that weapon\'s bonus.',
    },
  },
  notModeled: ['The weapon order is set in the champion\'s controls. The sentry always attacks the main target and Onslaught always has an enemy in range. Severum\'s overheal shield and Gravitum\'s slow strength are not modeled.'],
  start(s) {
    show(s);
  },
  actions: {
    AA(s) {
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      // An attack ordered while Moonshot or the Vigil's shot is in the air waits for the mark.
      if (b.markAt > s.now) s.runUntil(Math.min(s.deadline, b.markAt));
      const marked = (b.marks.get(s.target)?.until ?? 0) > s.now;
      // 📖 wiki: a marked enemy is shot by the off-hand weapon from up to 1800 units (by the main one when Calibrum is off-hand).
      const weapon = marked ? (off(s) === 'Calibrum' ? main(s) : off(s)) : main(s);
      const spec = ATTACK[weapon];
      const target = s.target;
      let taken: Mark | undefined;
      s.basicAttack({
        label: `AA (${weapon})`,
        range: marked ? MOONSHOT.markRange : s.stat('attackRange') + (spec.range ?? 0),
        missileSpeed: marked ? spec.missile || ATTACK.Calibrum.missile : spec.missile, windupPercent: spec.windup,
        onLaunch() {
          if (weapon === 'Gravitum') b.slowAt = s.now + s.distance / spec.missile;
          // 📖 wiki: the shot at a mark is free; the mark belongs to this attack from its launch.
          if (!marked) return spend(s, 1);
          taken = b.marks.get(target);
          b.marks.delete(target);
          if (target === s.targets[0]) s.buff(card, 'Calibrum mark on the target', false);
        },
        replaceDamage(ad, launchDistance) {
          const raw = ad * (spec.mult ?? 1) * crit(s);
          const dealt = s.damage({ key: card + ':AA', label: `AA (${weapon})`, type: 'physical', raw, launchDistance, tags: ['BasicAttack'] });
          weaponEffect(s, weapon, target, dealt, false);
        },
        onImpact() {
          const m = taken;
          if (m) {
            s.hit('P:mark', 'Calibrum mark', m.count * (MOONSHOT.markBase + MOONSHOT.markBonusAd * bonusAd(s)) + m.bonus, { target });
          }
          if (weapon !== 'Crescendum') return;
          chakramStrikes(s, target);
          // The next attack waits for the blade to come back, and may start at once when it does.
          if (chakrams(s) && target.champion) addChakrams(s, 0);
          s.nextAttackAt = s.now + CHAKRAM.linger + s.distance / (CHAKRAM.back + CHAKRAM.backPerBonusAs * bonusAs(s));
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const weapon = main(s);
      const other = off(s);
      const name = NAMES[weapon];
      // Binding Eclipse ordered while a Gravitum attack is in the air waits for it to land.
      if (weapon === 'Gravitum' && !slowedNow(s).length && b.slowAt > s.now) s.runUntil(Math.min(s.deadline, b.slowAt));
      if (weapon === 'Gravitum' && !slowedNow(s).length) s.skip('Q: no enemy is slowed by Gravitum');
      const range = weapon === 'Calibrum' ? MOONSHOT.range : weapon === 'Severum' ? ONSLAUGHT.range : weapon === 'Infernum' ? DUSKWAVE.range : weapon === 'Crescendum' ? SENTRY.range : Infinity;
      const t = s.begin(`Q ${name}`, 'Q', range, () =>
        weapon === 'Gravitum' && !slowedNow(s).length ? 'Q: Gravitum slow expired before cast' : undefined);
      s.spendMana('Q');
      const begun = (at: number) => {
        s.startCooldown('Q', at);
        b.ready[weapon] = s.cooldownUntil.Q;
        s.castDone('Q', `${name} cast`);
        spend(s, AMMO.ability);
      };
      const targets = s.targetsHit(a.targets);
      if (weapon === 'Calibrum') {
        const release = s.busyUntil = t + MOONSHOT.cast;
        s.at(release, () => {
          begun(release);
          const d = s.distance;
          const target = s.target;
          b.markAt = release + d / MOONSHOT.speed;
          s.at(b.markAt, () => {
            s.hit('Q:moonshot', name, scaling(s, MOONSHOT), { target, launchDistance: d });
            mark(s, target);
          });
        });
      } else if (weapon === 'Severum') {
        begun(t);
        // Measured (AP5): 6 / 7 / 8 strikes at 1.5% / 66% / 111% bonus attack speed, and the first one deals its damage twice.
        const count = Math.floor(ONSLAUGHT.attacks * (1 + ONSLAUGHT.perBonusAs * bonusAs(s)) + 1e-9);
        // Measured: the first strike after 0.5 s, then pairs (a short gap, then one twice as long) up to 1.7 s.
        const units = Array.from({ length: count }, (_, i) => i === 0 ? 0 : i % 2 ? 1 : 2);
        const unit = (ONSLAUGHT.last - ONSLAUGHT.first) / Math.max(1, units.reduce((a, x) => a + x, 0));
        let at = t + ONSLAUGHT.first;
        const end = s.busyUntil = t + ONSLAUGHT.duration;
        s.nextAttackAt = Math.max(s.nextAttackAt, end);
        for (let i = 0; i < count; i++) {
          at += units[i] * unit;
          // The first strike is both weapons at once; then they alternate, the off-hand weapon first (AP4: 4 chakrams of 7 hits).
          for (const with_ of i === 0 ? [other, weapon] : [i % 2 ? other : weapon]) {
            s.at(at, () => strike(s, 'Q:onslaught', name, with_, byLevel(s, ONSLAUGHT.ad) * s.stat('ad') * crit(s), s.target));
          }
        }
      } else if (weapon === 'Gravitum') {
        const bound = slowedNow(s);
        const release = s.busyUntil = t + ECLIPSE.cast;
        s.at(release, () => {
          begun(release);
          for (const target of bound) {
            b.slowed.delete(target);
            s.hit('Q:eclipse', name, scaling(s, ECLIPSE), { target, cc: ECLIPSE.root });
          }
        });
      } else if (weapon === 'Infernum') {
        const release = s.busyUntil = t + DUSKWAVE.cast;
        const volley = t + DUSKWAVE.wave + DUSKWAVE.volley;
        s.at(t + DUSKWAVE.wave, () => { for (const target of targets) s.hit('Q:duskwave', name, scaling(s, DUSKWAVE), { target }); });
        s.at(release, () => begun(release));
        s.at(volley, () => { for (const target of targets) strike(s, 'Q:volley', 'Duskwave volley', other, s.stat('ad') * crit(s), target); });
      } else {
        const release = s.busyUntil = t + SENTRY.cast;
        s.at(release, () => begun(release));
        // Measured: a shot every 1.106 / attack speed seconds from the end of the cast, for about 4.35 s.
        const gap = SENTRY.perAttackSpeed / s.stat('attackSpeed');
        for (let at = release + gap; at <= release + SENTRY.active + 1e-9; at += gap) {
          s.at(at, () => strike(s, 'Q:sentry', name, other, scaling(s, SENTRY) * crit(s), s.target));
        }
      }
    },
    W(s) {
      if (!s.learned('W')) return;
      const b = state(s);
      const t = s.begin('W Phase', 'W');
      s.startCooldown('W', t);
      [b.queue[0], b.queue[1]] = [b.queue[1], b.queue[0]];
      show(s);
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Moonlight Vigil', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      const weapon = main(s);
      const targets = s.targetsHit(a.targets);
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        const d = s.distance;
        const landed = release + Math.max(0, d - VIGIL_RADIUS) / s.spell('R', 'ApheliosRMis').missile.speed;
        s.at(landed, () => {
          const extra = weapon === 'Infernum' ? s.calc('R', 'InfernumRBonusDamage') : 0;
          for (const target of targets) s.hit('R', 'Moonlight Vigil', s.calc('R', 'MaxDamage') + extra, { target, launchDistance: d });
          if (weapon === 'Severum') s.heal(card, 'Moonlight Vigil (Severum)', s.dv('R', 'SeverumRHealBonus'));
          if (weapon === 'Crescendum') addChakrams(s, s.dv('R', 'CrescendumRBonusMinis'));
        });
        if (weapon === 'Calibrum') state(s).markAt = landed + VIGIL_FOLLOW;
        s.at(landed + VIGIL_FOLLOW, () => {
          const raw = s.stat('ad') * (1 + s.dv('R', 'CritDamageMod') * s.critChance() * (s.stat('critDamage') - 1));
          for (const target of targets) {
            strike(s, 'R:attack', 'Moonlight Vigil attack', weapon, raw, target, weapon === 'Gravitum' ? s.dv('R', 'GravitumRRootDuration') : undefined);
            // The empowered mark: Calibrum's own mark came with the strike, this adds the bonus to it.
            if (weapon === 'Calibrum') state(s).marks.get(target)!.bonus += s.dv('R', 'CalibrumRMarkBonusDamage');
          }
        });
      });
    },
  },
};
