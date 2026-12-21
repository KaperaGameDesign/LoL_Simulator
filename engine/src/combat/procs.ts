// Proc system: turns the `procs` and `amps` sections of effect cards (effects/*.json) into reactions to the
// engine's trigger points. One instance per simulation; plugged into the Sim as its CombatHooks.
//
// Order: sources in build order (champion, items in slot order, runes), procs in card order.
// Cause chains: everything a proc does (damage, triggers, scheduled hits) carries the chain of sources that led to it,
// and a source never reacts to a chain it is already in. So a source never reacts to its own damage, and no two
// effects can feed each other forever (First Strike ⇄ Riftmaker).
// Targets: a proc acts on the target of its trigger (its damage, DoT, debuff stacks, CC checks); its counters and
// cooldown are the champion's unless the card says per target. Card format: effects/README.md.

import { effectSources, ownShare, type Source } from '../build.ts';
import { ccMatches, evalExpr, inDamageClass, type Card, type DamageType, type EffectTargets, type Expr, type ExprEnv, type Proc, type ProcAction, type ProcCondition, type TargetReduction, type TriggerPoint } from '../effects.ts';
import { Evaluator, type EvalResult } from '../formula.ts';
import { critMultiplier, currentHp, type Target } from './damage.ts';
import { attackTiming, total } from '../stats.ts';
import type { AmpPart, CombatHooks, DamageRequest, Sim, Trigger } from './sim.ts';
import { SCRIPTS } from './scripts/index.ts';

const EPS = 1e-9;
/** Delay of a DoT's first tick after application (✔ Practice Tool 2026-12-10: 0.06–0.2 s, server ticks). */
const FIRST_TICK = 0.1;
/** Step of a decaying buff (stacks `decay`), s. */
const DECAY_STEP = 0.25;

/** Conditions that change state when checked: evaluated last, only when all the others hold. */
const STATEFUL = (c: ProcCondition) => 'every' in c || 'oncePerCast' in c;

/** Built-in variables of combat expressions (besides card controls and stack ids). */
export const COMBAT_VARS = [
  'level', 'ranged', 'minute', 'questJungle', 'combatTime', 'distance', 'effectiveness', 'critChance', 'critMult', 'targetBonusHp',
  'targetMaxHp', 'targetHp', 'targetHpPercent', 'targetMissingHpPercent', 'targetHpAfter', 'targetHpAfterPercent', 'attackWindup', 'damageDealt', 'damageRaw', 'dotElapsed',
  'hp', 'maxHp', 'bonusHp', 'hpPercent', 'hpMissing', 'missingHp', 'damageTaken', 'overheal', 'shieldGained', 'shieldDuration',
  'ccDuration', 'summonerCooldown', 'ultimateCooldown', 'mana', 'manaCost', 'damageTakenRaw', 'shieldExtra', 'allyHeal', 'allyShield',
];

/** Everything a proc action or script gets. */
export interface ProcContext {
  sim: Sim;
  src: Source;
  card: Card;
  proc: Proc;
  trigger: Trigger;
  /** The trigger's target (default: the primary one). */
  target: Target;
  procs: ProcSystem;
  env(extra?: Record<string, number>): ExprEnv;
  label: string;
}

interface Debuff {
  key: string;
  src: Source;
  reduce: TargetReduction;
}

export class ProcSystem implements CombatHooks {
  readonly sources: Source[];
  private debuffs = new Map<string, Debuff>();
  private counters = new Map<string, { t: number; instance: number }[]>();
  /** Decaying buffs: the latest application of each (an older one stops stepping). */
  private decays = new Map<string, number>();
  private overlapping = new Map<string, Map<string, number>>();
  private dots = new Map<string, { start: number; end: number; env: ExprEnv; scale: number; nextAt: number; queued: boolean }>();
  /** Free-form state for proc scripts, by key. */
  readonly memory = new Map<string, unknown>();
  /** Trigger points some proc of the build reacts to. */
  private points = new Set<string>();

  constructor(sim: Sim) {
    const seen = new Set<string>();
    this.sources = effectSources(sim.data, sim.cards, sim.input).filter((s) => {
      if (seen.has(s.key) || !(s.card?.procs?.length || s.card?.amps?.length)) return false;
      seen.add(s.key);
      return true;
    });
    for (const s of this.sources) for (const p of s.card?.procs ?? []) this.points.add(p.on);
  }

  listens(point: TriggerPoint): boolean {
    return this.points.has(point);
  }

  // ---------------------------------------------------------------- expressions

  /** Expression environment of a source at this moment. */
  env(sim: Sim, src: Source, card: Card, trigger?: Trigger, extra: Record<string, number> = {}): ExprEnv {
    const ctx = src.ctx(sim.sheet, card.spell);
    const note = (r: EvalResult, what: string) => {
      if (r.missing.length) sim.warn(`${src.name}: missing from data ${r.missing.join(', ')} (${what})`);
      if (r.unsupported.length) sim.warn(`${src.name}: unsupported ${r.unsupported.join(', ')} (${what})`);
    };
    const t = trigger?.target ?? sim.target;
    const ranged = trigger?.rangedHit && src.key !== 'rune:8021' ? true : sim.sheet.ranged;
    // procs see the target's HP before the triggering hit (✔ Dark Harvest, Coup de Grace); targetHpAfter: after it (The Collector)
    const hp = trigger?.targetHp ?? currentHp(t);
    const vars: Record<string, number> = {
      level: sim.sheet.level, ranged: ranged ? 1 : 0, minute: sim.input.minute ?? 0, questJungle: sim.input.quest === 'jungle' ? 1 : 0, combatTime: sim.combatTime(), distance: sim.distance,
      effectiveness: trigger?.effectiveness ?? 1, targetMaxHp: t.maxHp, targetHp: hp, targetHpPercent: hp / t.maxHp,
      targetMissingHpPercent: 1 - hp / t.maxHp, damageDealt: trigger?.damage?.final ?? 0, damageRaw: trigger?.damage?.raw ?? 0,
      dotElapsed: 0, targetBonusHp: t.bonusHp, targetHpAfter: currentHp(t), targetHpAfterPercent: currentHp(t) / t.maxHp,
      attackWindup: attackTiming(sim.champion, total(sim.sheet, 'attackSpeed'), sim.kit.attackWindup?.(sim.sheet.level)).windupTime,
      // crit as the basic attack uses it (average by default): for effects that change how an attack crits
      critChance: sim.critChance(), critMult: critMultiplier(sim.stat('critChance'), sim.stat('critDamage'), sim.crit),
      // the champion's own HP: now, max, bonus, missing; "hurt": the damage taken; "overheal": the healing over max HP
      hp: sim.hp, maxHp: sim.stat('hp'), bonusHp: sim.sheet.bonus.hp ?? 0, hpPercent: sim.hp / sim.stat('hp'), hpMissing: 1 - sim.hp / sim.stat('hp'),
      missingHp: sim.stat('hp') - sim.hp, damageTaken: trigger?.hurt?.amount ?? 0, overheal: trigger?.overheal ?? 0,
      // "shielded": the new shield (a shield to the end of the fight counts as an hour)
      shieldGained: trigger?.shield?.amount ?? 0, shieldDuration: Math.min(3600, trigger?.shield?.duration ?? (trigger?.allyHeal ? trigger.allyHeal.duration ?? 3600 : 0)),
      // "cc": how long the CC lasts; "summoner": the spell's cooldown with summoner haste
      ccDuration: trigger?.ccDuration ?? 0, summonerCooldown: trigger?.summonerCooldown ?? 0,
      // the ultimate's full cooldown at its rank, with haste (Axiom Arc's refund)
      ultimateCooldown: sim.cooldownOf('R'),
      // mana now; "manaSpent": what it cost (Rod of Ages' Eternity); "hurt": the damage before resistances
      mana: sim.mana, manaCost: trigger?.manaSpent ?? 0, damageTakenRaw: trigger?.hurt?.raw ?? 0,
      // "damage": the extra damage the target's shield took (Serpent's Fang heals for it)
      shieldExtra: trigger?.damage?.shieldExtra ?? 0,
      // "allyHealed": the heal or the shield the ally got (0 for an ability's, or for the other kind)
      allyHeal: trigger?.allyHeal?.kind === 'heal' ? trigger.allyHeal.amount : 0, allyShield: trigger?.allyHeal?.kind === 'shield' ? trigger.allyHeal.amount : 0,
      ...Object.fromEntries(sim.build.controls.filter((c) => c.source === src.key).map((c) => [c.control.id, c.value])),
      ...Object.fromEntries(armIds(card).map((id) => [id, sim.stacks.count(armKey(src, id)) > 0 ? sim.armValues.get(armKey(src, id)) ?? 0 : 0])),
      ...this.stackVars(sim, src, card, t),
      ...extra,
    };
    return {
      level: sim.sheet.level, ranged, vars,
      data: (name) => {
        if (!ctx) return 0;
        const r: EvalResult = { value: 0, terms: [], unsupported: [], missing: [] };
        const v = new Evaluator(ctx).dv(name, r);
        note(r, name);
        return v;
      },
      calc: (name) => {
        if (!ctx) return 0;
        const r = new Evaluator(ctx).calc(name);
        note(r, name);
        return r.value;
      },
      stat: (name, part) => (part === 'base' ? sim.sheet.base[name] ?? 0 : part === 'bonus' ? sim.sheet.bonus[name] ?? 0 : part === 'own' ? ownShare(sim.build, name, src.key) : sim.stat(name)),
    };
  }

  /**
   * Fight start with pre-stacked combat state (docs/UI_LISTS.md §1.5): a stack that keeps a card control in step
   * (`control`) starts with the control's value, on its normal timer from 0 (toggles count as 1 stack); without a
   * value in `state`, the control's default (Dead Man's Plate starts with full Momentum).
   */
  private seed(sim: Sim) {
    for (const src of this.sources) {
      const card = src.card!;
      for (const proc of card.procs ?? []) {
        for (const a of proc.do) {
          if (!('stacks' in a) || !a.control) continue;
          const n = Number(sim.state[src.key]?.[a.control] ?? sim.build.controls.find((c) => c.source === src.key && c.control.id === a.control)?.value ?? 0);
          const key = stackKey(src, a.stacks, !!a.onTarget);
          const on = a.onTarget ? sim.target : undefined;
          if (n <= 0 || (on?.stacks ?? sim.stacks).count(key) > 0) continue;
          const env = this.env(sim, src, card);
          if (a.reduce) this.debuffs.set(key, { key, src, reduce: a.reduce });
          sim.addStacks(key, n, a.max === undefined ? Infinity : evalExpr(a.max, env), evalExpr(a.duration, env), a.policy ?? 'refresh',
            stackWatcher(sim, src, a, true), on);
        }
      }
    }
  }

  /** Stack counts of a card, by stack id (champion side and on the given target). */
  private stackVars(sim: Sim, src: Source, card: Card, target: Target): Record<string, number> {
    const out: Record<string, number> = {};
    for (const id of stackIds(card)) out[id] = sim.stacks.count(stackKey(src, id, false)) + target.stacks.count(stackKey(src, id, true));
    return out;
  }

  // ---------------------------------------------------------------- CombatHooks

  private burns?: Set<string>;
  /** Sources with a burn that any damage of the champion starts and refreshes. */
  private get sustained(): Set<string> {
    return this.burns ??= new Set(this.sources.filter((s) => s.card?.procs?.some(isSustainedBurn)).map((s) => s.key));
  }

  trigger(sim: Sim, trig: Trigger) {
    if (trig.point === 'start') this.seed(sim);
    for (const src of this.sources) {
      if (trig.cause?.includes(src.key) || (trig.source && trig.source !== src.key)) continue;
      const card = src.card!;
      for (const proc of card.procs ?? []) {
        if (proc.on !== trig.point) continue;
        if (trig.storeSpellblade && proc.cooldownKey !== 'spellblade') continue;
        if (trig.skipSpellblade && proc.do.some(a => 'arm' in a && a.arm === 'spellblade')) continue;
        const target = trig.target ?? sim.target;
        if (!reaches(src, proc, target)) continue;
        // An aura that any damage keeps burning (Immolate) ignores the ticks of another burn that any damage keeps
        // burning (the Elder Dragon's). Otherwise the two would feed each other until the target dies.
        if (trig.point === 'damage' && isAura(proc) && trig.cause?.some((key) => this.sustained.has(key))) continue;
        // Patch 14.16: Relic Cannon can apply Carve alongside the triggering AA or Q.
        // Absolution shares its damage key but is not the on-hit.
        const relicCarve = src.key === 'item:3071' && proc.name === 'Carve'
          && trig.damage?.key === 'champion:Senna:P' && trig.tags.includes('OnHit');
        // 📖 wiki Black Cleaver and Graves: every pellet of New Destiny applies Carve, up to 4 stacks an attack.
        const pelletCarve = src.key === 'item:3071' && proc.name === 'Carve' && trig.damage?.key === 'champion:Graves:AA';
        const icdKey = (proc.cooldownKey ?? `${src.key}:${proc.name}`) + (relicCarve ? ':relic' : '') + (proc.cooldownPerTarget ? `@${target.id}` : '');
        if (proc.cooldown !== undefined && !pelletCarve && !sim.icd.ready(icdKey, sim.now)) continue;
        const env = this.env(sim, src, card, trig);
        const conds = proc.when ?? [];
        // counters change state, so they are checked last, only when everything else holds
        if (!conds.filter((c) => !STATEFUL(c)).every((c) => this.holds(sim, src, c, env, trig))) continue;
        if (!conds.filter(STATEFUL).every((c) => this.holds(sim, src, c, env, trig))) continue;
        if (proc.cooldown !== undefined) sim.icd.claim(icdKey, sim.now, hastedCooldown(sim, src, proc, evalExpr(proc.cooldown, env)));
        const label = proc.name.startsWith(src.name) ? proc.name : `${src.name}: ${proc.name}`;
        const pc: ProcContext = { sim, src, card, proc, trigger: trig, target, procs: this, label, env: (extra) => this.env(sim, src, card, trig, extra) };
        sim.entry('proc', label, src.key, quietProc(proc) ? { quiet: true } : {});
        const saved = sim.cause;
        sim.cause = [...(trig.cause ?? []), src.key];
        try {
          for (const a of proc.do) this.act(pc, a, icdKey);
        } finally {
          sim.cause = saved;
        }
      }
    }
  }

  amplifiers(sim: Sim, req: DamageRequest, type: DamageType): AmpPart[] {
    const out: AmpPart[] = [];
    const trig: Trigger = { point: 'damage', tags: req.tags ?? [], slot: req.slot, effectiveness: 1, instance: req.instance ?? sim.instance, cause: sim.cause, target: req.target ?? sim.target };
    for (const src of this.sources) {
      for (const amp of src.card!.amps ?? []) {
        if (amp.to && !amp.to.includes('damage')) continue;
        if (!reaches(src, amp, trig.target!)) continue;
        const env = this.env(sim, src, src.card!, trig);
        if (!(amp.when ?? []).every((c) => this.holds(sim, src, c, env, trig, type))) continue;
        const value = evalExpr(amp.value, env);
        if (!value) continue;
        const label = amp.name.startsWith(src.name) ? amp.name : `${src.name}: ${amp.name}`;
        out.push({ key: src.key, label, value, bucket: amp.bucket ?? 'additive' });
        if (amp.timeline === 'buff') sim.buff(src.key, label, true);
      }
    }
    return out;
  }

  healAmplifiers(sim: Sim, source: string, kind: 'heal' | 'shield'): AmpPart[] {
    const out: AmpPart[] = [];
    // a kit's heal or shield names its ability: "champion:Janna:R"
    const slot = /^champion:[^:]+:([A-Z]+)/.exec(source)?.[1];
    const trig: Trigger = { point: 'cast', tags: [], slot, effectiveness: 1, instance: sim.instance, cause: sim.cause };
    for (const src of this.sources) {
      for (const amp of src.card!.amps ?? []) {
        if (!amp.to?.includes(kind)) continue;
        const env = this.env(sim, src, src.card!, trig);
        if (!(amp.when ?? []).every((c) => this.holds(sim, src, c, env, trig))) continue;
        const value = evalExpr(amp.value, env);
        if (value) out.push({ key: src.key, label: amp.name.startsWith(src.name) ? amp.name : `${src.name}: ${amp.name}`, value, bucket: 'additive' });
      }
    }
    return out;
  }

  targetReduction(sim: Sim, target: Target): Target['reduction'] {
    const base = target.reduction;
    let armorKeep = 1 - base.armorPercent;
    let mrKeep = 1 - base.mrPercent;
    let armorFlat = base.armorFlat;
    let mrFlat = base.mrFlat;
    for (const d of this.debuffs.values()) {
      const n = target.stacks.count(d.key);
      if (!n) continue;
      const env = this.env(sim, d.src, d.src.card!, { point: 'damage', tags: [], effectiveness: 1, instance: sim.instance, target });
      const v = (e?: Expr) => (e === undefined ? 0 : evalExpr(e, env) * n);
      // percent reductions from different sources multiply (§3.2); stacks of one source add up
      armorKeep *= 1 - v(d.reduce.armorPercent);
      mrKeep *= 1 - v(d.reduce.mrPercent);
      armorFlat += v(d.reduce.armorFlat);
      mrFlat += v(d.reduce.mrFlat);
    }
    return { armorPercent: 1 - armorKeep, mrPercent: 1 - mrKeep, armorFlat, mrFlat };
  }

  // ---------------------------------------------------------------- conditions

  holds(sim: Sim, src: Source, c: ProcCondition, env: ExprEnv, trig: Trigger, damageType?: DamageType): boolean {
    const num = (e: Expr) => evalExpr(e, env);
    const type = damageType ?? trig.damage?.type ?? trig.hurt?.type;
    const target = trig.target ?? sim.target;
    if ('tag' in c) return trig.tags.includes(c.tag);
    if ('or' in c) return c.or.some((group) => group.every((x) => this.holds(sim, src, x, env, trig, damageType)));
    if ('damageClass' in c) return inDamageClass(trig.tags, c.damageClass);
    if ('repeat' in c) return (trig.attack !== undefined) === c.repeat;
    if ('notCausedBy' in c) return !(trig.cause ?? []).includes(c.notCausedBy);
    if ('anyTag' in c) return c.anyTag.some((x) => trig.tags.includes(x));
    if ('notTag' in c) return !trig.tags.includes(c.notTag);
    if ('damageType' in c) return type !== undefined && (Array.isArray(c.damageType) ? c.damageType : [c.damageType]).includes(type);
    if ('slot' in c) {
      const slots = [c.slot].flat();
      // A champion with no R ultimate says itself what counts as one (Udyr's Awakened casts).
      if (sim.kit.ultimate && slots.includes('R')) return slots.some((x) => x !== 'R' && x === trig.slot) || sim.kit.ultimate(sim, trig);
      return trig.slot !== undefined && slots.includes(trig.slot);
    }
    if ('armed' in c) return sim.stacks.count(armKey(src, c.armed)) > 0;
    if ('notArmed' in c) return sim.stacks.count(armKey(src, c.notArmed)) === 0;
    if ('cooldownReady' in c) return sim.icd.ready(c.cooldownReady, sim.now);
    if ('cooldownReadyOnTarget' in c) return sim.icd.ready(`${c.cooldownReadyOnTarget}@${(trig.target ?? sim.target).id}`, sim.now);
    if ('onCooldown' in c) return !sim.icd.ready(c.onCooldown, sim.now);
    if ('marked' in c) return ((this.memory.get(`marks:${c.marked}`) as number[] | undefined) ?? []).includes(trig.instance);
    if ('oncePerCast' in c) {
      const key = `${src.key}:once:${c.oncePerCast}`;
      const last = this.memory.get(key) as { instance: number; t: number } | undefined;
      if (last?.instance === trig.instance && (c.again === undefined || sim.now - last.t < num(c.again) - EPS)) return false;
      this.memory.set(key, { instance: trig.instance, t: sim.now });
      return true;
    }
    if ('stacksAtLeast' in c) return (env.vars[c.stacksAtLeast[0]] ?? 0) >= num(c.stacksAtLeast[1]) - EPS;
    if ('targetHpBelow' in c) return env.vars.targetHpPercent < num(c.targetHpBelow);
    if ('targetHpAbove' in c) return env.vars.targetHpPercent > num(c.targetHpAbove);
    if ('cc' in c) return trig.cc !== undefined && ccMatches(trig.cc, c.cc);
    if ('targetHasCC' in c) return sim.hasCC(target, c.targetHasCC, trig.instance);
    if ('appliesCC' in c) return sim.appliedCC(target, c.appliesCC, trig.instance);
    if ('nearbyFor' in c) {
      const elapsed = sim.motion.mode === 'legacy' ? sim.now : sim.motion.nearbyFor(num(c.radius), sim.now);
      return elapsed >= num(c.nearbyFor) - EPS;
    }
    if ('distanceAtLeast' in c) return sim.distance >= num(c.distanceAtLeast) - EPS;
    if ('recentDamage' in c) {
      const from = sim.now - num(c.recentDamage[0]) - EPS;
      const dealt = sim.damages.filter((d) => d.target === target.id && d.t >= from).reduce((s, d) => s + d.final, 0);
      return target.champion && target.maxHp > 0 && dealt >= num(c.recentDamage[1]) * target.maxHp - EPS;
    }
    if ('atLeast' in c) return num(c.atLeast[0]) >= num(c.atLeast[1]) - EPS;
    if ('healKind' in c) return trig.point === 'overheal' && trig.tags.includes(c.healKind);
    if ('hpBelow' in c) {
      const hp = trig.point === 'beforeHurt' ? trig.hurt!.hpAfter : sim.hp;
      return hp < num(c.hpBelow) * sim.stat('hp') - EPS;
    }
    if ('hpAbove' in c) return (trig.point === 'beforeHurt' ? trig.hurt!.hpAfter : sim.hp) > num(c.hpAbove) * sim.stat('hp');
    if ('takenWithin' in c) {
      const from = sim.now - num(c.takenWithin[0]) - EPS;
      return sim.hurts.filter((h) => h.t >= from).reduce((s, h) => s + h.amount, 0) >= num(c.takenWithin[1]) - EPS;
    }
    if ('notHurtFor' in c) {
      const [secs, kind] = c.notHurtFor;
      const last = sim.hurts.findLast((h) => !kind || h.type === kind);
      return !last || sim.now - last.t >= num(secs) - EPS;
    }
    if ('ranged' in c) return env.ranged === c.ranged;
    if ('every' in c) {
      const key = `${src.key}:count:${c.id}${c.perTarget ? `@${target.id}` : ''}`;
      const window = c.window === undefined ? Infinity : num(c.window);
      let list = this.counters.get(key) ?? [];
      const ref = c.from === 'first' ? list[0] : c.from === 'last' ? list.at(-1) : undefined;
      if (c.from) { if (ref && sim.now - ref.t > window + EPS) list = []; }
      else list = list.filter((h) => sim.now - h.t <= window + EPS);
      if (!(c.distinct && list.some((h) => h.instance === trig.instance))) list.push({ t: sim.now, instance: trig.instance });
      const hit = list.length >= num(c.every);
      // a counted hit that does not fire it yet: a small dot on the timeline (Electrocute 1/3, 2/3)
      if (!hit) sim.entry('stack', `${c.label ?? src.name}: ${list.length}/${num(c.every)}`, src.key);
      if (hit) list = [];
      this.counters.set(key, list);
      return hit;
    }
    throw new Error(`unknown proc condition ${JSON.stringify(c)}`);
  }

  // ---------------------------------------------------------------- actions

  private act(pc: ProcContext, a: ProcAction, icdKey: string) {
    const { sim, src, target } = pc;
    const num = (e: Expr, extra?: Record<string, number>) => evalExpr(e, pc.env(extra));
    if ('damage' in a) {
      // tags (effects.ts DAMAGE_TAGS): Proc, or ActiveSpell for an item active (✔ actives trigger ability effects);
      // + Item for items, + OnHit for on-hit damage, + the card's own (exceptions such as Aftershock's ActiveSpell)
      const tags = [pc.trigger.point === 'active' ? 'ActiveSpell' : 'Proc', ...itemTag(src), ...(a.onHit ? ['OnHit'] : []), ...(a.tags ?? [])];
      // on-hit damage scales with on-hit effectiveness; other damage with the trigger's procScale if the card says so (Katarina R)
      const scale = a.onHit ? pc.trigger.effectiveness : procScale(pc);
      const to = a.other ? (target === sim.target ? sim.nearbyEnemies()[0] : sim.target) : target;
      const deal = () => {
        const raw = num(a.damage) * scale;
        if (pc.trigger.storeSpellblade) return pc.trigger.storeSpellblade(raw);
        if (raw <= 0 || !to) return; // e.g. a ramp at 0 s of combat
        const label = a.label ? `${src.name}: ${a.label}` : pc.label;
        const conversion = pc.proc.cooldownKey === 'spellblade' && a.onHit
          ? sim.kit.spellbladeConversion?.(sim, pc.trigger.instance) ?? 0 : 0;
        const ev = sim.convertedDamage({ key: src.key, label, type: a.damageType, raw, tags, instance: pc.trigger.instance, target: to, lifeSteal: a.lifeSteal }, conversion);
        if (a.drain !== undefined && ev.final > 0) sim.drain(src.key, `${label}: heal`, ev.final * num(a.drain));
      };
      const delay = a.delay === undefined ? 0 : num(a.delay);
      const interval = a.interval === undefined ? 0 : num(a.interval);
      const hits = a.hits === undefined ? 1 : num(a.hits);
      for (let i = 0; i < hits; i++) {
        const t = delay + i * interval;
        if (t > 0) sim.at(sim.now + t, deal);
        else deal();
      }
    } else if ('dot' in a) {
      this.startDot(pc, a);
    } else if ('stacks' in a) {
      const key = stackKey(src, a.stacks, !!a.onTarget);
      if (a.reduce) this.debuffs.set(key, { key, src, reduce: a.reduce });
      const store = a.onTarget ? target.stacks : sim.stacks;
      const [add, max, duration] = [a.add === undefined ? 1 : num(a.add), a.max === undefined ? Infinity : num(a.max), num(a.duration)];
      const go = () => {
        if (a.decay === 'strongest' && a.control) {
          // Each bracket has its own timer, but only the best remaining speed applies.
          store.clear(key); // discard any seeded amount and its expiry
          const bonuses = this.overlapping.get(key) ?? new Map<string, number>();
          this.overlapping.set(key, bonuses);
          const watch = stackWatcher(sim, src, a);
          this.decaySteps(sim, key + ':' + pc.proc.name, duration, fraction => {
            if (fraction) bonuses.set(pc.proc.name, Math.min(add, max) * fraction);
            else bonuses.delete(pc.proc.name);
            watch?.(Math.round(Math.max(0, ...bonuses.values()) * 1000) / 1000);
          });
          return;
        }
        const before = store.count(key);
        sim.addStacks(key, add, max, duration, a.policy ?? 'refresh', stackWatcher(sim, src, a), a.onTarget ? target : undefined);
        const after = store.count(key);
        if (a.timeline === 'stack' && after > before) stackMark(sim, src, a.label ?? src.name, after, max);
        if (a.decay && a.control) this.decaySteps(sim, key, duration, fraction => {
          const n = sim.stacks.count(key);
          if (n > 0) sim.setState(src.key, a.control!, Math.round(n * fraction * 1000) / 1000);
        });
      };
      const [delay, interval] = [a.delay === undefined ? 0 : num(a.delay), a.interval === undefined ? 0 : num(a.interval)];
      for (let i = 0, hits = a.hits === undefined ? 1 : num(a.hits); i < hits; i++) {
        const t = delay + i * interval;
        if (t > 0) sim.at(sim.now + t, go);
        else go();
      }
    } else if ('regen' in a) {
      const duration = num(a.duration);
      sim.refreshRegen(src.key, pc.label, duration, () => num(a.regen) / duration);
    } else if ('heal' in a) {
      const amount = num(a.heal);
      const label = a.label ? `${src.name}: ${a.label}` : pc.label;
      const delay = a.delay === undefined ? 0 : num(a.delay);
      const interval = a.interval === undefined ? 0 : num(a.interval);
      const go = () => {
        if (a.healKind === 'drain') sim.drain(src.key, label, amount);
        else if (a.target !== 'ally') sim.heal(src.key, label, amount, false, a.raw);
        if (a.target === 'ally' || a.target === 'both') sim.heal(src.key, label, amount, true, a.raw);
      };
      for (let i = 0, hits = a.hits === undefined ? 1 : num(a.hits); i < hits; i++) {
        const t = delay + i * interval;
        if (t > 0) sim.at(sim.now + t, go);
        else go();
      }
    } else if ('shield' in a) {
      const label = a.label ? `${src.name}: ${a.label}` : pc.label;
      const opts = { duration: a.duration === undefined ? undefined : num(a.duration), decay: a.decay, against: a.against, cap: a.cap === undefined ? undefined : num(a.cap), raw: a.raw };
      const amount = num(a.shield);
      if (a.target !== 'ally') sim.shield(src.key, label, amount, opts);
      if (a.target === 'ally' || a.target === 'both') sim.shield(src.key, label, amount, { ...opts, ally: true });
    } else if ('arm' in a) {
      if (a.value !== undefined) sim.armValues.set(armKey(src, a.arm), num(a.value));
      sim.addStacks(armKey(src, a.arm), 1, 1, num(a.window), 'refresh');
    } else if ('moved' in a) {
      sim.moved(a.moved, src.key, a.toward, a.chargesEnergized);
    } else if ('block' in a) {
      sim.block(src.key, a.label ? `${src.name}: ${a.label}` : pc.label, num(a.block), Math.round(num(a.count)), num(a.duration));
    } else if ('mark' in a) {
      this.mark(a.mark, pc.trigger.instance);
    } else if ('consume' in a) {
      sim.stacks.clear(armKey(src, a.consume));
    } else if ('clear' in a) {
      sim.stacks.clear(stackKey(src, a.clear, false));
      target.stacks.clear(stackKey(src, a.clear, true));
    } else if ('claimCooldown' in a) {
      const p = pc.card.procs?.find((x) => x.name === a.claimCooldown);
      if (!p) throw new Error(`${src.name}: no proc "${a.claimCooldown}" to put on cooldown`);
      sim.icd.claim((p.cooldownKey ?? `${src.key}:${p.name}`) + (p.cooldownPerTarget ? `@${target.id}` : ''), sim.now, num(a.for));
    } else if ('abilityCooldownReduce' in a) {
      for (const slot of [a.slot].flat()) sim.reduceCooldown(slot, num(a.abilityCooldownReduce));
    } else if ('cooldownReduceBy' in a) {
      sim.icd.reduce(a.key ?? icdKey, num(a.cooldownReduceBy));
    } else if ('addToControl' in a) {
      const now = Number(sim.build.controls.find((c) => c.source === src.key && c.control.id === a.addToControl)?.value ?? 0);
      const max = a.max === undefined ? Infinity : num(a.max);
      sim.setState(src.key, a.addToControl, Math.min(max, now + num(a.value)));
    } else if ('busy' in a) {
      sim.busyUntil = Math.max(sim.busyUntil, sim.now + num(a.busy));
    } else if ('resetAttack' in a) {
      sim.nextAttackAt = Math.min(sim.nextAttackAt, sim.now);
    } else if ('mana' in a) {
      if (sim.usesEnergy && src.key === 'rune:8009') {
        const values = sim.data.runes.perks['8009'].dataValues;
        sim.restoreEnergy(pc.trigger.point === 'takedown' ? values.PercentManaRestore * sim.stat('energy') : values.EnergyRestore);
      } else sim.restoreMana(num(a.mana));
    } else if ('allyBuff' in a) {
      // an effect on the ally (Ardent Censer's, Shurelya's): a timeline dot and a line in the ally summary
      sim.entry('proc', `${src.name}: ${a.allyBuff} (ally)`, src.key, { ally: true });
    } else if ('cc' in a) {
      const [duration, delay] = [num(a.duration), a.delay === undefined ? 0 : num(a.delay)];
      if (a.lifetime !== undefined && delay >= num(a.lifetime) - EPS) {
        sim.note(`${pc.label}: expired before reaching the target`);
        return;
      }
      if (delay > 0) sim.at(sim.now + delay, () => sim.applyCC(a.cc, duration, target));
      else sim.applyCC(a.cc, duration, target);
    } else if ('cooldownReduce' in a) {
      const key = a.key ?? icdKey;
      sim.icd.reduce(key, sim.icd.remaining(key, sim.now) * num(a.cooldownReduce));
    } else if ('script' in a) {
      const fn = SCRIPTS[a.script];
      if (!fn) throw new Error(`${src.name}: unknown script ${a.script}`);
      fn(pc, a);
    }
  }

  /**
   * A decaying buff (stacks `decay`): its control falls from the stack count to 0 over `duration`, one step every
   * DECAY_STEP with the value at the step's middle (the same total as an even decay). A new application restarts it.
   */
  private decaySteps(sim: Sim, key: string, duration: number, update: (fraction: number) => void) {
    const gen = (this.decays.get(key) ?? 0) + 1;
    this.decays.set(key, gen);
    const steps = Math.max(1, Math.round(duration / DECAY_STEP));
    const step = (i: number) => {
      if (this.decays.get(key) !== gen) return;
      update(i === steps ? 0 : 1 - (i + 0.5) / steps);
      if (i < steps) sim.at(sim.now + duration / steps, () => step(i + 1));
    };
    step(0);
  }

  /**
   * Damage over time: a tick every `tick` s, damage per tick = perSecond × tick. Stats are read when the DoT is
   * applied (✔ Blackfire: AP bought during the burn changes nothing); only `dotElapsed` (time since the burn started)
   * changes per tick. Most effects use FIRST_TICK. Cards may specify an immediate or delayed first tick.
   * A new application while it runs extends it to `duration` from now (never shortens it), takes the new stats
   * (✔ Practice Tool), and the tick rhythm goes on. Each target has its own burn. The burn takes the procScale of the
   * hit that applied it last (✔ K7: Liandry from Katarina's R ticks for 25%).
   */
  private startDot(pc: ProcContext, a: Extract<ProcAction, { dot: string }>) {
    const { sim, src, target } = pc;
    const key = `${src.key}:dot:${a.dot}@${target.id}`;
    const env = pc.env();
    const end = sim.now + evalExpr(a.duration, env);
    const tick = evalExpr(a.tick, env);
    const first = a.firstTick === undefined ? Math.min(tick, FIRST_TICK) : evalExpr(a.firstTick, env);
    if (!(tick > 0) || !(first >= 0)) throw new Error(`Invalid tick timing for ${key}`);
    const running = this.dots.get(key);
    const dot = running && running.end >= sim.now - EPS ? running :
      { start: sim.now, end, env, scale: 1, nextAt: sim.now + first, queued: false };
    dot.end = Math.max(dot.end, end);
    dot.env = env;
    dot.scale = procScale(pc);
    this.dots.set(key, dot);
    const label = a.label ? `${src.name}: ${a.label}` : pc.label;
    // A refresh after the last scheduled tick can extend the burn past the next tick.
    const next = () => {
      if (dot.queued || dot.nextAt > dot.end + EPS) return;
      dot.queued = true;
      sim.at(dot.nextAt, () => {
        dot.queued = false;
        dot.nextAt = sim.now + tick;
        const elapsed = sim.now - dot.start;
        const perSecond = evalExpr(a.perSecond, { ...dot.env, vars: { ...dot.env.vars, dotElapsed: elapsed } });
        const strong = a.strongAfter !== undefined && elapsed >= evalExpr(a.strongAfter, dot.env) - EPS;
        if (a.within === undefined || sim.distance <= evalExpr(a.within, dot.env) + EPS) {
          sim.damage({ key: src.key, label, type: a.damageType, raw: perSecond * tick * dot.scale, tags: ['Proc', 'Periodic', ...itemTag(src)], target, strong });
        }
        next();
      });
    };
    next();
  }

  /** Marks an attack/cast instance (condition `marked`). */
  mark(id: string, instance: number) {
    this.memory.set(`mark:${id}`, instance);
    // the last few marked instances: an attack still in flight keeps its mark when the next one is marked (Fiendhunter Bolts)
    const recent = (this.memory.get(`marks:${id}`) as number[] | undefined) ?? [];
    this.memory.set(`marks:${id}`, [...recent.slice(-7), instance]);
  }

  /** When the active of a source is ready: the latest internal cooldown of its "active" procs. */
  activeReadyAt(sim: Sim, source: string, from = sim.now): number {
    const src = this.sources.find((s) => s.key === source);
    let t = from;
    for (const p of src?.card?.procs ?? []) if (p.on === 'active') t = Math.max(t, sim.icd.readyTime(p.cooldownKey ?? `${src!.key}:${p.name}`));
    return t;
  }
}

/**
 * A proc's cooldown with haste: items with item haste, summoner spells with summoner haste (📖 wiki Haste: item haste
 * covers item passives as well as actives). Static cooldowns and other sources keep theirs.
 */
export function hastedCooldown(sim: Sim, src: Source, proc: Proc, cooldown: number): number {
  if (proc.static) return cooldown;
  const haste = src.key.startsWith('item:') ? sim.stat('itemHaste') : src.key.startsWith('summoner:') ? sim.stat('summonerHaste') : 0;
  return (cooldown * 100) / (100 + haste);
}

/** A proc whose effect shows on the timeline by itself: no dot of its own (Proc.mark). */
/** Whether a proc or amplifier works on this target (effects.ts EffectTargets): only lane minions are told apart. */
function reaches(src: Source, rule: { targets?: EffectTargets }, target: Target): boolean {
  const targets = rule.targets ?? (src.key.startsWith('rune:') ? 'champions' : 'all');
  return target.minion ? targets !== 'champions' : targets !== 'minions';
}

function quietProc(proc: Proc): boolean {
  if (proc.mark) return proc.mark === 'none';
  return proc.do.every((a) => 'damage' in a || 'dot' in a || 'regen' in a || 'heal' in a || 'shield' in a || 'block' in a || 'moved' in a || 'script' in a || 'mark' in a || 'consume' in a || 'clear' in a || ('stacks' in a && a.timeline));
}

/** A stack gained, for the timeline: a small dot, a big one when it reaches the maximum. */
export function stackMark(sim: Sim, src: Source, label: string, count: number, max: number) {
  const full = count >= max - EPS;
  sim.entry('stack', `${label}: ${Math.round(count * 10) / 10}${Number.isFinite(max) ? `/${max}` : ''}${full ? ' (max)' : ''}`, src.key, full ? { full: true } : {});
}

/** What follows a stack count: the card control (`control`) and the buff bar (`timeline: "buff"`). */
function stackWatcher(sim: Sim, src: Source, a: Extract<ProcAction, { stacks: string }>, seeded = false): ((n: number) => void) | undefined {
  const control = a.control;
  if (!control && a.timeline !== 'buff') return undefined;
  return (n) => {
    if (control) sim.setState(src.key, control, seeded && typeof sim.state[src.key]?.[control] === 'boolean' ? n > 0 : n);
    if (a.timeline === 'buff') sim.buff(src.key, a.label ?? src.name, n > 0);
  };
}

/** The triggering hit's procScale, for procs that take it (Proc.takesProcScale). */
function procScale(pc: ProcContext): number {
  return pc.proc.takesProcScale ? pc.trigger.procScale ?? 1 : 1;
}

/** Damage from an item carries the Item tag (wiki: Damage → Tags). */
/** Item tag: damage from non-champion spells, items and summoner spells (effects.ts DAMAGE_TAGS). */
export function itemTag(src: Source): string[] {
  return src.key.startsWith('item:') || src.key.startsWith('summoner:') ? ['Item'] : [];
}

export function stackKey(src: Source, id: string, onTarget: boolean): string {
  return `${onTarget ? 'target:' : ''}${src.key}:${id}`;
}

/** A damage-over-time effect that any damage starts and refreshes: no condition, no cooldown. */
const isSustainedBurn = (proc: Proc) => proc.on === 'damage' && !proc.when?.length && proc.cooldown === undefined && proc.do.some((a) => 'dot' in a);
/** Such a burn that only works near the target (Immolate). */
const isAura = (proc: Proc) => isSustainedBurn(proc) && proc.do.some((a) => 'dot' in a && a.within !== undefined);

/** Armed states are shared by id across sources: items with one Unique passive (Spellblade) share one. */
function armKey(_src: Source, id: string): string {
  return `arm:${id}`;
}

/** Per-card lists read on every trigger (cards do not change during a run). */
const memo = <T>(fn: (card: Card) => T) => {
  const cache = new WeakMap<Card, T>();
  return (card: Card): T => {
    if (!cache.has(card)) cache.set(card, fn(card));
    return cache.get(card)!;
  };
};

/** Ids the card arms with a value (usable as variables in its expressions: the value while armed). */
export const armIds = memo((card) => [...new Set((card.procs ?? []).flatMap((p) => p.do.flatMap((a) => ('arm' in a && a.value !== undefined ? [a.arm] : []))))]);

/** Stack ids a card defines (usable as variables in its expressions). */
export const stackIds = memo((card) => {
  const ids = new Set<string>();
  // stacks actions, and scripts that keep a stack counter (perSecond)
  for (const p of card.procs ?? []) for (const a of p.do) {
    if ('stacks' in a) ids.add(a.stacks);
    else if ('script' in a && typeof a.counter === 'string') ids.add(a.counter);
  }
  return [...ids];
});

/** Plugs the proc system of the build into a simulation. */
export function installProcs(sim: Sim): ProcSystem {
  const ps = new ProcSystem(sim);
  sim.hooks = ps;
  return ps;
}
