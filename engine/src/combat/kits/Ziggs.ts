// Ziggs: Short Fuse on attacks, Bouncing Bomb, Satchel Charge, Hexplosive Minefield (three mines by default) and
// Mega Inferno Bomb.
// Sources, assumptions and open questions: mechanics/champions/Ziggs.md.
import type { Sim, Kit } from '../sim.ts';

const basis = 'PBE Ziggs and League Wiki Notes, mechanics/champions/Ziggs.md';
/** 📖 wiki: each bounce takes 0.495 s; the first throw reaches 850 units. */
const BOUNCE = 0.495;
/** Measured (ZI1): thrown 550 units, three mines hit at once 0.82 s after the cast: 0.465 s after landing. */
const MINES = { arm: 0.465, usual: 3, all: 11 };
/** 📖 wiki: within 2700 units the bomb lands 1.617 s after the cast starts; farther it flies at 2250. */
const INFERNO = { fixed: 1.617, within: 2700, speed: 2250 };

interface State { fuse: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { fuse: 0 });
  return states.get(s)!;
}
/** Short Fuse: every ability cast takes 4 / 5 / 6 s off its cooldown, at the start of the cast. */
function cast(s: Sim) {
  const b = state(s);
  b.fuse = Math.max(s.now, b.fuse - s.calc('P', 'SpellCdr'));
}

export const Ziggs: Kit = {
  alias: 'Ziggs', priority: ['Q', 'E', 'W', 'R', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis, note: 'Short Fuse: every 12 s, sooner with ability casts.' },
    Q: { damageType: 'magic', tags: ['AOE'], basis },
    W: { damageType: 'magic', tags: ['AOE'], basis },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis, note: 'The first mine; the others deal 40%.' },
    R: { damageType: 'magic', tags: ['AOE'], basis, note: 'Outside the centre: 65%.' },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 1400, cast: 0.25 };
    if (slot === 'W') return { range: 1000, cast: 0.25 };
    if (slot === 'E') return { range: 900, cast: 0.25 };
    if (slot === 'R') return { range: 5000, cast: 0.375 };
  },
  ui: {
    area: ['Q', 'W', 'E', 'R'],
    params: {
      W: [{ id: 'detonate', label: 'Detonate on landing', type: 'toggle', default: true }],
      E: [{ id: 'mines', label: 'Mines that hit', type: 'number', min: 1, max: MINES.all, step: 1, hint: '3 (thrown onto a champion)' }],
      R: [{ id: 'center', label: 'The enemy is in the centre', type: 'toggle', default: true }],
    },
    hints: {
      AA: 'Short Fuse adds magic damage every 12 s; each ability cast shortens the wait by 4 / 5 / 6 s.',
      Q: 'Past 850 units the bomb bounces: 0.495 s per bounce.',
      W: 'Explodes on landing, or after 4 s when left alone.',
      E: 'Eleven mines; thrown onto a champion about three go off. The first deals full damage, the others 40%.',
      R: 'Lands 1.617 s after the cast starts within 2700 units.',
    },
  },
  notModeled: ['Satchel Charge\'s knockback, its jump and the turret execution are not modeled. Mines are set off when they arm; walking through more of them is the "Mines that hit" option.'],
  start(s) {
    s.buff('champion:Ziggs', 'Short Fuse', true);
  },
  actions: {
    AA(s) {
      const b = state(s);
      s.basicAttack({
        onImpact() {
          if (b.fuse > s.now + 1e-9) return;
          s.hit('P', 'Short Fuse', s.calc('P', 'TotalDamage'));
          const ready = b.fuse = s.now + s.spell('P').cooldown[1];
          s.buff('champion:Ziggs', 'Short Fuse', false);
          const arm = () => {
            if (b.fuse > s.now + 1e-9) return void s.at(b.fuse, arm, 'expiry');
            s.buff('champion:Ziggs', 'Short Fuse', true);
          };
          s.at(ready, arm, 'expiry');
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Bouncing Bomb', 'Q', 1400);
      s.spendMana('Q');
      cast(s);
      const release = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        const first = s.dv('Q', 'MaxRange');
        const reach = [first, first + s.dv('Q', 'MaxRangeFirstBounce')];
        const bounces = d <= reach[0] ? 0 : d <= reach[1] ? 1 : 2;
        const targets = s.targetsHit(a.targets);
        s.at(release + Math.min(d, first) / s.spell('Q', 'ZiggsQSpell').missile.speed + bounces * BOUNCE, () => {
          for (const target of targets) s.hit('Q', 'Bouncing Bomb', s.calc('Q', 'TotalDamage'), { target, launchDistance: d });
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Satchel Charge', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      cast(s);
      const release = s.busyUntil = t + s.spell('W').spellCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const d = s.distance;
        const targets = s.targetsHit(a.targets);
        const landed = release + d / s.spell('W').missile.speed;
        s.at(a.detonate === false ? landed + s.dv('W', 'BombDuration') : landed, () => {
          for (const target of targets) s.hit('W', 'Satchel Charge', s.calc('W', 'TotalDamage'), { target, launchDistance: d });
        });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Hexplosive Minefield', 'E', s.spell('E').castRange[s.rank('E')]);
      s.spendMana('E');
      cast(s);
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const d = s.distance;
        const mines = Math.max(1, Math.min(MINES.all, Math.round(Number(a.mines ?? MINES.usual))));
        const targets = s.targetsHit(a.targets);
        s.at(release + d / s.spell('E', 'ZiggsE2').missile.speed + MINES.arm, () => {
          for (const target of targets) {
            for (let i = 0; i < mines; i++) {
              s.hit('E', i ? 'Hexplosive Minefield (40%)' : 'Hexplosive Minefield', s.calc('E', i ? 'ReducedDamage' : 'TotalDamage'), { target, cc: s.dv('E', 'SlowDuration'), launchDistance: d });
            }
          }
        });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Mega Inferno Bomb', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      cast(s);
      const release = s.busyUntil = t + s.spell('R').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
      });
      const d = s.distance;
      const targets = s.targetsHit(a.targets);
      s.at(d <= INFERNO.within ? t + INFERNO.fixed : release + d / INFERNO.speed, () => {
        for (const target of targets) s.hit('R', 'Mega Inferno Bomb', s.calc('R', a.center === false ? 'BlastDamage' : 'EmpoweredDamage'), { target, launchDistance: d });
      });
    },
  },
};
