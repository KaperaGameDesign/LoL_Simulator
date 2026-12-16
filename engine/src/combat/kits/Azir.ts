import type { Sim, Kit, AttackOptions } from '../sim.ts';
import { ammo, type Stock } from '../charges.ts';

const card = 'champion:Azir';
const basis = 'PBE Azir, League Wiki and level 6 soldier measurements';
const states = new WeakMap<Sim, { stock: Stock; soldiers: number }>();
function state(s: Sim) {
  if (!states.has(s)) {
    states.set(s, { stock: ammo(s, 'W', 'W charges'), soldiers: 0 });
    s.counter('Soldiers', 0);
  }
  return states.get(s)!;
}
function requireSoldier(s: Sim, slot: string, range: number, label: string) {
  s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
  if (!state(s).soldiers) s.skip(slot + ': summon a Sand Soldier with W first');
  const start = s.begin(label, slot, range, () => state(s).soldiers ? undefined : slot + ': Sand Soldier expired before cast');
  s.spendMana(slot);
  return start;
}

export const Azir: Kit = {
  alias: 'Azir', priority: ['W', 'Q', 'R', 'AA'],
  start(s) { state(s); },
  rules: { Q: { requiresSoldier: true }, E: { requiresSoldier: true }, W: { fixedCooldown: true } },
  sustainedReady(s, slot) {
    return (slot === 'Q' || slot === 'E') && !state(s).soldiers ? Infinity : 0;
  },
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'W:stab': { damageType: 'magic', tags: ['BasicAttack', 'AOE'], basis },
    'W:pierce': { damageType: 'magic', tags: ['AOE'], basis },
    E: { damageType: 'magic', basis },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'airborne', basis },
  },
  preview(slot) {
    if (slot === 'W') return { range: 525 };
    if (slot === 'E') return { range: 1100, cast: 0 };
    if (slot === 'R') return { range: 650 };
  },
  ui: {
    area: ['AA', 'Q', 'R'],
    params: { E: [{ id: 'hit', type: 'toggle', label: 'Collide with champion · damage + W charge', default: true }] },
    hints: {
      AA: 'All active soldiers strike together. Only the first applies on-hit effects.',
      W: 'Summon for 10 s. Uses one of two charges and keeps the attack timer.',
      Q: 'Requires W. Each target takes damage once, regardless of soldier count.',
      E: 'Requires W. Without a collision, Azir dashes and receives only the shield.',
    },
  },
  notModeled: ['No Sun Disc, turret decay, individual soldier positions or mid-dash redirects. All active soldiers are in formation.'],
  actions: {
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Arise!', 'W', 525 + s.dv('P', 'SoldierStabRange'));
      const b = state(s);
      s.spendMana('W');
      s.startCooldown('W', t);
      b.stock.spend(s.cooldownOf('W'));
      const end = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(end, () => {
        s.castDone('W');
        s.counter('Soldiers', ++b.soldiers);
        s.at(s.now + s.dv('W', 'SoldierDuration'), () => s.counter('Soldiers', --b.soldiers), 'expiry');
      });
    },
    AA(s, a) {
      const b = state(s);
      const opts: AttackOptions = {
        dynamicRange: () => b.soldiers ? s.dv('P', 'SoldierDeactivationRange') + s.dv('P', 'SoldierStabRange') : s.stat('attackRange'),
        beforeAttack() {
          const count = b.soldiers;
          if (!count) return;
          opts.missileSpeed = 0;
          opts.effectiveness = s.dv('W', 'OnHitMultiplier');
          opts.replaceDamage = () => {
            const raw = s.calc('W', 'TotalDamage') * (1 + (count - 1) * s.dv('W', 'SubsequentDamageMod') / 100);
            const label = count + (count === 1 ? ' Sand Soldier' : ' Sand Soldiers');
            s.hit('W:stab', label, raw, { lifeSteal: false });
            for (const target of s.targetsHit(a.targets).slice(1)) {
              s.hit('W:pierce', label + ' · pierce', raw * s.calc('W', 'SecondaryTargetDamageMod'), { target });
            }
          };
        },
      };
      s.basicAttack(opts);
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = requireSoldier(s, 'Q', 720 + s.dv('Q', 'SpearLength'), 'Q Conquering Sands');
      const end = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(end, () => {
        s.startCooldown('Q', end);
        s.castDone('Q');
        for (const target of s.targetsHit(a.targets)) s.hit('Q', 'Conquering Sands', s.calc('Q', 'TotalDamage'), { target, cc: 1 });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = requireSoldier(s, 'E', s.dv('E', 'CastRange'), 'E Shifting Sands');
      s.startCooldown('E', t);
      s.castDone('E');
      s.shield(card, 'Shifting Sands', s.calc('E', 'TotalShield'), { duration: s.dv('E', 'ShieldDuration') });
      const end = s.busyUntil = t + s.distance / s.dv('E', 'DashSpeed');
      s.at(end, () => {
        s.moved('dash', card, s.distance, true);
        if (a.hit === false) return;
        s.hit('E', 'Shifting Sands', s.calc('E', 'TotalDamage'));
        if (s.target.champion) state(s).stock.grant();
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin("R Emperor's Divide", 'R', 650);
      s.spendMana('R');
      const end = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(end, () => {
        s.startCooldown('R', end);
        s.castDone('R');
        for (const target of s.targetsHit(a.targets)) s.hit('R', "Emperor's Divide", s.calc('R', 'TotalDamage'), { target, cc: 1 });
      });
    },
  },
};
