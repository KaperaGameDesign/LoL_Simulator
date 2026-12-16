import type { Sim, Kit, Action, KitParam } from '../sim.ts';
import { attackTiming } from '../../stats.ts';
import { critMultiplier } from '../damage.ts';
import { ammo, type Stock } from '../charges.ts';

const card = 'champion:Gangplank';
const basis = 'PBE Gangplank and League Wiki, mechanics/champions/Gangplank.md';
type Keg = { id: number; group: number; hp: number; next: number; decay: number; stored: number; targets: number; pending: boolean };
const states = new WeakMap<Sim, { stock: Stock; kegs: Keg[]; id: number; passive: number; speed: number; shot: number }>();
function state(s: Sim) {
  if (!states.has(s)) {
    states.set(s, { stock: ammo(s, 'E', 'E charges'), kegs: [], id: 0, passive: 0, speed: 0, shot: 0 });
    s.counter('Kegs', 0);
    s.counter('Trial by Fire', 1);
  }
  return states.get(s)!;
}
function haste(s: Sim) {
  const b = state(s);
  const end = b.speed = s.now + s.dv('P', 'MoveSpeedDuration');
  s.setState(card, 'speed', s.calc('P', 'MoveSpeed'));
  s.at(end, () => { if (b.speed === end) s.setState(card, 'speed', 0); }, 'expiry');
}
function passive(s: Sim) {
  const b = state(s);
  if (s.now < b.passive) return;
  const ready = b.passive = s.now + s.dv('P', 'Cooldown');
  s.counter('Trial by Fire', 0);
  s.at(ready, () => { if (b.passive === ready) s.counter('Trial by Fire', 1); });
  haste(s);
  const count = s.dv('P', 'DoTDuration') / 0.25;
  const raw = s.calc('P', 'TotalDamage') / count;
  for (let i = 1; i <= count; i++) s.at(s.now + i * 0.25, () => s.hit('P', 'Trial by Fire', raw));
}

function remove(s: Sim, keg: Keg) {
  const kegs = state(s).kegs;
  const index = kegs.indexOf(keg);
  if (index < 0) return false;
  kegs.splice(index, 1);
  s.counter('Kegs', kegs.filter(k => !k.pending).length);
  return true;
}
function place(s: Sim, a: Action) {
  const b = state(s);
  const decay = s.calc('E', 'BarrelDecayTime');
  const id = ++b.id;
  const group = a.link === false ? id : b.kegs.findLast(k => !k.pending)?.group ?? id;
  const keg: Keg = { id, group, hp: 3, next: s.now + decay, decay, stored: 0, targets: a.targets ?? 1, pending: false };
  b.kegs.push(keg);
  s.counter('Kegs', b.kegs.filter(k => !k.pending).length);
  s.note('Keg ' + id + ' · chain ' + group + ' · 3 HP');
  const age = () => {
    if (!b.kegs.includes(keg) || keg.hp <= 1) return;
    keg.hp--;
    s.note('Keg ' + id + ' · ' + keg.hp + ' HP');
    keg.next = s.now + decay;
    if (keg.hp > 1) s.at(keg.next, age);
  };
  s.at(keg.next, age);
  s.at(s.now + s.dv('E', 'BarrelDuration'), () => { if (!keg.pending) remove(s, keg); }, 'expiry');
}
function strike(s: Sim, keg: Keg, raw: number, separation: number) {
  const b = state(s);
  if (!b.kegs.includes(keg) || keg.pending) return s.warn('Keg no longer available at impact');
  s.fire({ point: 'hit', instance: s.instance, effectiveness: 1, tags: ['BasicAttack'], target: s.target,
    storeSpellblade(value) { keg.stored = value; } });
  if (--keg.hp > 0) {
    s.note('Keg ' + keg.id + ' · ' + keg.hp + ' HP' + (keg.stored ? ' · Spellblade stored' : ''));
    return;
  }
  const chain = b.kegs.filter(k => k.group === keg.group && !k.pending);
  const seen = new Set<number>();
  const explode = (k: Keg, index: number) => {
    if (!remove(s, k)) return;
    b.passive = 0;
    s.counter('Trial by Fire', 1);
    haste(s);
    s.note('Keg ' + k.id + ' exploded · Trial by Fire ready');
    if (separation > 345 + index * 690 + 1e-6 && s.motion.mode !== 'legacy') return;
    for (const target of s.targetsHit(k.targets)) {
      if (seen.has(target.id)) continue;
      seen.add(target.id);
      s.applyCC('slow', s.dv('E', 'DebuffDuration'), target);
      s.damage({ key: card + ':E', slot: 'E', type: 'physical', tags: ['ActiveSpell', 'AOE'], target,
        label: 'Powder Keg' + (keg.stored ? ' + Spellblade' : ''),
        raw: raw + keg.stored + (target.champion ? s.dv('E', 'BonusDamageToChampions') : 0),
        armorIgnore: s.dv('E', 'BarrelArmorPenetration') / 100 });
    }
  };
  for (const k of chain) k.pending = true;
  chain.forEach((k, i) => {
    if (i) s.at(s.now + i * 0.33, () => explode(k, i));
    else explode(k, i);
  });
}

// Auto times the attack to land at 1 HP. An immediate strike can prime a keg instead.
function aim(s: Sim, a: Action, shot: boolean) {
  s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
  if (a.aim === 'champion') return;
  const b = state(s);
  const free = s.now;
  if (b.shot > s.now) s.runUntil(Math.min(s.deadline, b.shot));
  const keg = b.kegs.find(k => !k.pending);
  if (!keg) {
    if (a.aim === 'prime') s.skip('No active Powder Keg');
    return;
  }
  const reach = 345 + (b.kegs.filter(k => k.group === keg.group).length - 1) * 690;
  const distance = Math.min(625, Math.max(0, s.distance - reach));
  const lead = shot ? 0.25 + distance / s.spell('Q', 'GangplankQProceed').missile.speed
    : attackTiming(s.champion, s.stat('attackSpeed')).windupTime;
  if (keg.hp > 1 && a.aim !== 'prime') {
    const ready = keg.next + (keg.hp - 2) * keg.decay;
    if (ready - lead > s.now) s.runUntil(Math.min(s.deadline, ready - lead + 0.000001));
  }
  const waited = s.now > free + 1e-6;
  return { keg, reach, distance, showWait() {
    if (!waited) return;
    const span = s.spans.at(-1)!;
    span.free = free;
    span.waited = 'keg ready';
  } };
}
const aimParam: KitParam = { id: 'aim', type: 'select', label: 'Target', hint: 'detonate oldest keg, else champion',
  options: [{ value: 'champion', label: 'Champion directly' }, { value: 'prime', label: 'Hit oldest keg immediately' }] };

export const Gangplank: Kit = {
  alias: 'Gangplank', priority: ['R', 'E', 'Q', 'AA'],
  start(s) { state(s); },
  sustainedReady(s, slot) {
    return slot === 'E' && state(s).kegs.some(k => !k.pending) ? Infinity : 0;
  },
  hits: {
    P: { damageType: 'true', tags: ['Periodic', 'Proc'], spell: false, basis },
    Q: { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, onAttack: true, rangedHit: true, basis },
    'E:keg': { damageType: 'physical', tags: ['AOE'], cc: 'slow', basis },
    R: { damageType: 'magic', tags: ['AOE', 'Periodic'], cc: 'slow', basis },
    'R:daughter': { damageType: 'true', tags: ['AOE'], cc: 'slow', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 625, cast: 0.25 };
    if (slot === 'R') return { range: 30000 };
  },
  ui: {
    area: ['E', 'R'],
    params: {
      AA: [aimParam], Q: [aimParam],
      E: [{ id: 'link', type: 'toggle', label: 'Link to previous keg', default: true }],
      R: [{ id: 'inside', type: 'toggle', label: 'Gangplank inside barrage', default: true }],
    },
    hints: {
      E: 'Linked kegs hit each enemy once per chain. Uncheck to start a separate chain. Set targets caught by this explosion.',
      Q: 'Auto waits for 1 HP. An early shot can store Spellblade. Direct shots do not use Trial by Fire.',
      AA: 'Auto detonates the oldest available keg. Attack the champion directly to use Trial by Fire.',
      R: 'Choose upgrades under champion settings. Targets stay inside for all waves.',
    },
  },
  notModeled: ['No enemy defuses, terrain or plunder. Chains are linear. Keg hits store Spellblade only. No CC removal or income simulation.'],
  actions: {
    AA(s, a) {
      const obj = aim(s, a, false);
      if (!obj) return s.basicAttack({ onImpact: () => passive(s) });
      s.basicAttack({ label: 'AA → keg ' + obj.keg.id, range: obj.reach + s.stat('attackRange'), objectAttack: true,
        onImpact: raw => strike(s, obj.keg, raw, Math.min(obj.reach, s.distance)) });
      obj.showWait();
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const obj = aim(s, a, true);
      const t = s.begin(obj ? 'Q → keg ' + obj.keg.id : 'Q Parrrley', 'Q', 625 + (obj?.reach ?? 0));
      obj?.showWait();
      s.spendMana('Q');
      const release = s.busyUntil = t + 0.25;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const distance = obj?.distance ?? s.distance;
        const hit = release + distance / s.spell('Q', 'GangplankQProceed').missile.speed;
        const separation = s.distance - distance;
        if (obj) state(s).shot = hit;
        s.at(hit, () => {
          const raw = s.calc('Q', 'ShotDamage') * critMultiplier(s.stat('critChance'), s.stat('critDamage'), s.crit);
          if (obj) strike(s, obj.keg, raw, separation);
          else s.hit('Q', 'Parrrley', raw, { launchDistance: distance });
        });
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Remove Scurvy', 'W');
      s.spendMana('W');
      const end = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(end, () => {
        s.startCooldown('W', end);
        s.castDone('W');
        s.heal(card, 'Remove Scurvy', s.calc('W', 'BaseHealth') + Math.max(0, s.stat('hp') - s.hp) * s.dv('W', 'PercentHeal') / 100);
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Powder Keg', 'E', 1000);
      const end = s.busyUntil = t + s.spell('E').mCastTime;
      s.startCooldown('E', end);
      state(s).stock.spend(s.dv('E', 'CooldownBetweenBarrels'));
      s.at(end, () => { s.castDone('E'); place(s, a); });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Cannon Barrage', 'R');
      s.spendMana('R');
      const end = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(end, () => {
        s.startCooldown('R', end);
        s.castDone('R');
        const upgrades = s.state[card] ?? {};
        const duration = s.dv('R', 'ZoneDuration');
        const groups = duration / s.dv('R', 'CannonInterval') + (upgrades.fire ? 2 : 0);
        const first = end + s.dv('R', 'CannonDelay');
        const targets = s.targetsHit(a.targets);
        if (upgrades.morale && a.inside !== false) {
          s.at(first, () => s.setState(card, 'rSpeed', s.dv('R', 'RaiseMoraleHaste') / 100));
          s.at(first + duration + s.dv('R', 'RaiseMoraleHasteDuration'), () => s.setState(card, 'rSpeed', 0));
        }
        for (let g = 0; g < groups; g++) for (let i = 0; i < 3; i++) {
          s.at(first + g * duration / groups + i * 0.25, () => {
            for (const target of targets) s.hit('R', 'Cannon Barrage', s.calc('R', 'OneWaveDamage'),
              { target, cc: s.dv('R', 'SlowDuration') });
          });
        }
        if (upgrades.daughter) s.at(first + 0.75, () => {
          for (const target of targets) s.hit('R:daughter', "Death's Daughter", s.calc('R', 'DeathsDaughterDamage'),
            { target, cc: s.dv('R', 'DeathsDaughterSlowDuration') });
        });
      });
    },
  },
};
