// Graves: shells and reload, pellets, End of the Line with a wall, Quickdraw and True Grit.
// Sources, assumptions and open questions: mechanics/champions/Graves.md.
import type { Sim, Kit } from '../sim.ts';
import { delayedArea } from '../abilities.ts';
import { growth } from '../../stats.ts';

const card = 'champion:Graves';
const basis = 'PBE Graves and League Wiki Notes, mechanics/champions/Graves.md';
const SHELLS = 2;
/** 🎮 GR1: topping up one shell takes about this long at every level and attack speed (1.23–1.29 s measured). */
const ONE_SHELL = 1.26;
/**
 * 🎮 GR1: the stat panel shows Graves' reloads per second in place of his attack speed (📖 wiki Notes). Readings:
 * level 1: 0.475, 0.643 with 105% and 0.651 with 150% bonus attack speed from items; level 15: 0.665; level 18 with
 * 150%: 0.891. Attack speed growth counts separately from other bonus attack speed, which peaks at 150%.
 * Recorded reloads, from the second shot to the next attack, are about 0.04 s longer than 1 / rate.
 */
const RELOAD = {
  /** Rate per 100% attack speed from levels: (0.665 − 0.475) / 39.8%. */
  perGrowth: 0.4774,
  /** Rate from 150% other bonus attack speed, level 1 and 18. */
  peak: [0.176, 0.1725],
  /** Share of the peak at 105%; linear below and between, which is an assumption. */
  knee: { bonus: 1.05, share: 0.168 / 0.176 },
  cap: 1.5,
  extra: 0.04,
};
/** 🎮 GR2: the second shot follows the first after 0.07 s plus this share of the normal attack time. */
const SECOND_SHOT = { fixed: 0.06, share: 0.69 };
const PELLETS = 4;

interface State { shells: number; timer: number; grit: number; gritEnd: number; gritWatch: boolean }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { shells: SHELLS, timer: 0, grit: 0, gritEnd: 0, gritWatch: false });
  return states.get(s)!;
}

/** Reloads of both shells per second: the number the game shows as his attack speed. */
export function reloadRate(s: Sim) {
  const level = Math.min(18, s.sheet.level);
  const stat = s.champion.stats.attackSpeed;
  const fromLevel = stat.perLevelPercent / 100 * growth(level);
  // 📖 wiki: 150–200% lowers the rate again by an unknown amount. It is held at the peak.
  const bonus = Math.max(0, Math.min(RELOAD.cap, (s.sheet.bonus.attackSpeed ?? 0) - fromLevel));
  const { knee } = RELOAD;
  const share = bonus <= knee.bonus ? knee.share * bonus / knee.bonus
    : knee.share + (1 - knee.share) * (bonus - knee.bonus) / (RELOAD.cap - knee.bonus);
  const peak = RELOAD.peak[0] + (RELOAD.peak[1] - RELOAD.peak[0]) * (level - 1) / 17;
  return stat.base + RELOAD.perGrowth * fromLevel + peak * share;
}

/** Seconds from the second shot until he can attack again. */
export function reloadTime(s: Sim) {
  return 1 / reloadRate(s) + RELOAD.extra;
}

function setShells(s: Sim, n: number) {
  state(s).shells = n;
  s.counter('Shells', n);
}

/**
 * After a shot or Quickdraw: an empty gun locks attacks for a full reload. With one shell left he starts topping up
 * after idling for as long as a full reload takes, and cannot attack while he does (🎮 GR1).
 */
function reload(s: Sim) {
  const b = state(s);
  const id = ++b.timer;
  const fill = () => { if (b.timer === id) setShells(s, SHELLS); };
  if (b.shells === 0) {
    const end = s.now + reloadTime(s);
    s.nextAttackAt = Math.max(s.nextAttackAt, end);
    s.at(end, fill);
  } else if (b.shells < SHELLS) {
    s.at(s.now + reloadTime(s), () => {
      if (b.timer !== id) return;
      s.nextAttackAt = Math.max(s.nextAttackAt, s.now + ONE_SHELL);
      s.at(s.now + ONE_SHELL, fill);
    });
  }
}

function refreshGrit(s: Sim) {
  const b = state(s);
  if (!b.grit) return;
  b.gritEnd = s.now + s.dv('E', 'BuffDuration');
  if (b.gritWatch) return;
  b.gritWatch = true;
  const check = (): void => {
    if (b.gritEnd > s.now + 1e-6) return s.at(b.gritEnd, check, 'expiry');
    b.gritWatch = false;
    b.grit = 0;
    s.setState(card, 'grit', 0);
    s.buff(card, 'True Grit', false);
  };
  s.at(b.gritEnd, check, 'expiry');
}

function addGrit(s: Sim, n: number) {
  const b = state(s);
  b.grit = Math.min(s.dv('E', 'MaxStacks'), b.grit + n);
  s.setState(card, 'grit', b.grit);
  s.buff(card, 'True Grit', true);
  refreshGrit(s);
}

export const Graves: Kit = {
  alias: 'Graves', priority: ['R', 'Q', 'W', 'E', 'AA'],
  hits: {
    Q: { damageType: 'physical', tags: ['AOE'], basis },
    'Q:detonation': { damageType: 'physical', tags: ['AOE'], basis },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    R: { damageType: 'physical', basis, note: 'The shell deals spell damage to the enemy it hits.' },
    'R:explosion': { damageType: 'physical', tags: ['AOE'], basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 800, cast: 0.25 };
    if (slot === 'W') return { range: 950, cast: 0.25 };
    if (slot === 'E') return { range: [275, 375], cast: 0 };
    if (slot === 'R') return { range: 1100, cast: 0.25 };
  },
  ui: {
    area: ['Q', 'W', 'R'],
    params: {
      AA: [{ id: 'pellets', label: 'Pellets hitting the target', type: 'number', min: 1, max: PELLETS, step: 1, hint: 'all 4' }],
      Q: [{ id: 'hits', label: 'Hits', type: 'select', hint: 'shell and detonation', options: [
        { value: 'pass', label: 'Shell only' }, { value: 'detonation', label: 'Detonation only' }] },
        { id: 'wall', label: 'Hits a wall (early detonation)', type: 'toggle', default: true },
        { id: 'wallDistance', label: 'Wall behind the target', type: 'number', min: 0, max: 800, step: 25, hint: '200' }],
      E: [{ id: 'toward', label: 'Dash toward the enemy (2 True Grit)', type: 'toggle', default: true }],
      R: [{ id: 'hit', label: 'Hit by', type: 'select', hint: 'the shell', options: [{ value: 'explosion', label: 'The explosion cone' }] }],
    },
    hints: {
      AA: 'A crit fires 6 pellets, scaled from the number set here. Two shells, then a reload.',
      Q: 'A wall within range detonates the round 0.2 s after impact instead of 2 s.',
      E: 'Loads one shell and resets the attack timer. Each pellet that hits shortens its cooldown by 0.5 s.',
      R: 'The shell and the cone never hit the same enemy. Other targets take the cone. Graves recoils 400 units.',
    },
  },
  notModeled: ['Reload speed is interpolated between five in-game readings and the second-shot timing is fitted to three recordings. Pellets on other enemies, knockback and Smoke Screen vision are not modeled.'],
  start(s) {
    s.counter('Shells', SHELLS);
  },
  onEvent(s, ev) {
    if (ev.point === 'damage' && ev.damage && ev.damage.final > 0 && (ev.target?.champion || ev.target?.epic)) refreshGrit(s);
  },
  actions: {
    AA(s, a) {
      // The previous shot decides whether this one waits for a reload.
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      const aimed = Math.max(1, Math.min(PELLETS, Math.round(a.pellets ?? PELLETS)));
      s.basicAttack({
        onLaunch() {
          setShells(s, Math.max(0, b.shells - 1));
          s.nextAttackAt = Math.min(s.nextAttackAt, s.now + SECOND_SHOT.fixed + SECOND_SHOT.share / s.stat('attackSpeed'));
          reload(s);
        },
        replaceDamage(_, launchDistance) {
          const crit = s.critChance();
          const boost = 1 + s.dv('P', 'CritDamageRatio') * (s.stat('critDamage') - 1);
          const single = s.calc('P', 'SingleBulletDamage'), multi = s.calc('P', 'MultiBulletDamage');
          // A crit fires half again as many pellets. Expected crits spread that damage over the normal pellets.
          const extra = aimed - 1, critExtra = Math.round(aimed * 1.5) - 1;
          const sure = crit >= 1 - 1e-9;
          const count = sure ? critExtra : Math.max(extra, crit > 0 && critExtra ? 1 : 0);
          const each = sure ? multi * boost : multi * ((extra ? 1 - crit : 0) + crit * boost * critExtra / count);
          s.damage({ key: card + ':AA', label: 'AA', type: 'physical', raw: single * (1 - crit + crit * boost), launchDistance, tags: ['BasicAttack'] });
          // 📖 wiki Notes: only the first pellet is basic damage with on-hit. The others still apply life steal, and
          // each one a stack of Black Cleaver's Carve (the exception is in procs.ts).
          for (let i = 0; i < count; i++) s.damage({ key: card + ':AA', label: 'AA pellet', type: 'physical', raw: each, launchDistance, lifeSteal: true });
          const landed = 1 + extra + crit * (critExtra - extra);
          if (s.rank('E') && s.cooldownUntil.E > s.now) s.cooldownUntil.E = Math.max(s.now, s.cooldownUntil.E - landed * s.dv('E', 'CooldownPerHit'));
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const range = s.spell('Q').castRange[s.rank('Q')];
      const t = s.begin('Q End of the Line', 'Q', range);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        const speed = s.spell('Q', 'GravesQLineMis').missile.speed;
        const mode = a.hits ?? 'both';
        if (mode !== 'detonation') s.at(release + d / speed, () => {
          for (const target of s.targetsHit(a.targets)) s.hit('Q', 'End of the Line · shell', s.calc('Q', 'TotalDamage'), { target, launchDistance: d });
        });
        if (mode === 'pass') return;
        const wallAt = d + Math.max(0, a.wallDistance ?? 200);
        const wall = a.wall !== false && wallAt <= range + 1e-6;
        if (a.wall !== false && !wall) s.note('End of the Line: the wall is out of range, the round waits 2 s');
        const end = wall ? wallAt : Math.max(range, d);
        const fuse = wall ? s.dv('Q', 'TerrainCollisionDelay') : 2;
        const back = (end - d) / s.spell('Q', 'GravesQReturn').missile.speed;
        s.at(release + end / speed + fuse + back, () => {
          for (const target of s.targetsHit(a.targets)) s.hit('Q:detonation', 'End of the Line · detonation', s.calc('Q', 'TotalDetonationDamage'), { target, launchDistance: d });
        });
      });
    },
    W: delayedArea({
      slot: 'W', label: 'W Smoke Screen', range: s => s.spell('W').castRange[s.rank('W')],
      delay: s => s.distance / s.spell('W', 'GravesSmokeGrenadeBoom').missile.speed,
      damage: 'ImpactDamage', ccDuration: s => s.dv('W', 'SlowDuration'),
    }),
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Quickdraw', 'E');
      const b = state(s);
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      const toward = a.toward !== false;
      const length = s.dv('E', 'DashMaxDistance');
      const end = s.busyUntil = t + length / s.dv('E', 'DashSpeed');
      // Quickdraw cancels a running reload and is the only reset of his attack timer (📖 wiki Notes).
      setShells(s, Math.min(SHELLS, b.shells + 1));
      s.nextAttackAt = t;
      reload(s);
      addGrit(s, toward ? 2 : 1);
      s.at(end, () => s.moved('dash', card, toward ? Math.min(length, Math.max(0, s.distance - 100)) : -length, true, false, length));
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Collateral Damage', 'R', s.spell('R', 'GravesChargeShotShot').castRange[s.rank('R')]);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        const d = s.distance;
        s.moved('dash', card, -s.dv('R', 'RKnockbackDistance'));
        s.at(release + d / s.spell('R', 'GravesChargeShotShot').missile.speed, () => {
          s.targetsHit(a.targets).forEach((target, i) => {
            if (i === 0 && a.hit !== 'explosion') s.hit('R', 'Collateral Damage · shell', s.calc('R', 'Damage'), { target, launchDistance: d });
            else s.hit('R:explosion', 'Collateral Damage · explosion', s.calc('R', 'FalloffDamage'), { target, launchDistance: d });
          });
        });
      });
    },
  },
};
