// Effect card check (effects/*.json): do they match the data of the current patch?
// After a patch this test shows cards whose dataValues or formulas disappeared or were renamed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { BUILTIN_VARS, CC_GROUPS, CC_TYPES, DAMAGE_CLASSES, DAMAGE_TAGS, MODES, TRIGGER_POINTS, exprRefs, type Card, type Expr, type ProcAction, type ProcCondition } from '../src/effects.ts';
import { COMBAT_VARS, armIds, stackIds } from '../src/combat/procs.ts';
import { SCRIPTS } from '../src/combat/scripts/index.ts';
import { computeBuild } from '../src/build.ts';
import { KITS } from '../src/combat/kits/index.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const STATS = new Set([
  'energy', 'energyRegen',
  ...Object.values(data.meta.itemStatFields),
  'basicHaste', 'ultimateHaste', 'attackRange', 'healingReceived', 'shieldReceived', 'itemHaste', 'summonerHaste', 'missingManaRestore', 'moveSpeedMultiplier', 'damageDelayed', 'size', 'immobilizeHaste', 'energizedRange', 'enemyAttackSpeed', 'critDamageTaken', 'shieldDamage', 'damageReduction', 'attackDamageReduction', 'attackBlock', 'manaHealInstead',
]);
/** Stats an expression can read: the ones effects change, and the final ones the build derives from them. */
const READABLE = new Set([...STATS, 'moveSpeed', 'basicAbilityHaste', 'ultimateAbilityHaste']);
const has = (obj: Record<string, unknown>, name: string) => Object.keys(obj).some((k) => k.toLowerCase() === name.toLowerCase());
/** dataValue or, for items, EffectNAmount (old system: elixirs). */
const hasData = (src: any, name: string) => has(src.dataValues, name)
  || Number(/^effect(\d+)amount$/i.exec(name)?.[1] ?? 0) - 1 in (src.effectAmount ?? []);

function sourceData(card: Card, spell?: string): { dataValues: Record<string, unknown>; calculations: Record<string, unknown> } {
  const [kind, key] = card.source.split(':');
  if (kind === 'item') return data.items[key];
  if (kind === 'rune') return data.runes.perks[key];
  if (kind === 'misc') return { dataValues: card.data ?? {}, calculations: {} };
  if (kind === 'summoner') { const sp = data.summoners![key]; return { ...sp, dataValues: { ...sp.dataValues, Cooldown: sp.cooldown } }; }
  const ch: any = loadChampion(key);
  const ab = ch.spells[spell ?? card.spell ?? ''];
  assert.ok(ab, `${card.file}: no ability ${spell ?? card.spell} (set "spell")`);
  return ab.spells[ab.root];
}

const CONDITIONS = new Set([
  'tag', 'anyTag', 'notTag', 'damageClass', 'repeat', 'notCausedBy', 'damageType', 'slot', 'armed', 'notArmed', 'cooldownReady', 'cooldownReadyOnTarget', 'onCooldown', 'oncePerCast', 'marked', 'stacksAtLeast',
  'targetHpBelow', 'targetHpAbove', 'cc', 'targetHasCC', 'appliesCC', 'distanceAtLeast', 'nearbyFor', 'atLeast', 'ranged', 'every', 'or', 'recentDamage',
  'hpBelow', 'hpAbove', 'takenWithin', 'notHurtFor', 'healKind',
]);
const TAGS = new Set<string>(DAMAGE_TAGS);
const CC_NAMES = new Set<string>([...CC_TYPES, ...Object.keys(CC_GROUPS)]);
const ACTIONS = new Set(['damage', 'dot', 'stacks', 'arm', 'consume', 'mark', 'clear', 'cooldownReduce', 'cooldownReduceBy', 'mana', 'addToControl', 'resetAttack', 'busy', 'script', 'claimCooldown', 'cc', 'heal', 'regen', 'shield', 'block', 'moved', 'abilityCooldownReduce', 'allyBuff']);
const EXPR_FIELDS = new Set(['damage', 'amount', 'delay', 'hits', 'interval', 'busy', 'again', 'perSecond', 'duration', 'tick', 'lifetime', 'firstTick', 'add', 'max', 'window', 'cooldownReduce', 'cooldownReduceBy', 'mana', 'value', 'for', 'heal', 'regen', 'strongAfter', 'drain', 'shield', 'cap', 'block', 'count', 'abilityCooldownReduce']);

for (const card of cards.values()) {
  test(`card ${card.file}`, () => {
    const [kind, key] = card.source.split(':');
    assert.ok(['item', 'rune', 'champion', 'misc', 'summoner'].includes(kind), `${card.file}: unknown source type ${kind}`);
    if (kind === 'summoner') assert.ok(data.summoners?.[key], `${card.file}: summoner spell ${key} not in data`);
    if (kind === 'misc') assert.ok(card.name && card.data, `${card.file}: a misc card needs "name" and "data"`);
    if (kind === 'item') assert.ok(data.items[key], `${card.file}: item ${key} not in data`);
    if (kind === 'rune') assert.ok(data.runes.perks[key], `${card.file}: rune ${key} not in data`);

    const controlIds = new Set((card.controls ?? []).map((c) => c.id));
    const check = (e: Expr | undefined, spell: string | undefined, where: string) => {
      const refs = exprRefs(e);
      const src = refs.data.length || refs.calc.length ? sourceData(card, spell) : null;
      for (const d of refs.data) assert.ok(hasData(src, d), `${card.file} ${where}: missing dataValue ${d}`);
      for (const c of refs.calc) assert.ok(has(src!.calculations, c), `${card.file} ${where}: missing formula ${c}`);
      for (const v of refs.vars) assert.ok(controlIds.has(v) || BUILTIN_VARS.includes(v), `${card.file} ${where}: unknown variable ${v}`);
      for (const s of refs.stats) assert.ok(READABLE.has(s), `${card.file} ${where}: unknown stat ${s}`);
    };
    if (typeof card.activeRange === 'object') check(card.activeRange, undefined, 'activeRange');
    if (typeof card.activeRange === 'number') assert.ok(card.activeRange > 0);
    for (const c of card.controls ?? []) {
      assert.ok(['toggle', 'number'].includes(c.type), `${card.file}: control type ${c.type}`);
      check(c.max, c.spell, `control ${c.id}`);
    }
    // combat: procs and amplifiers (expressions may also use combat variables and the card's stack ids)
    const combatVars = new Set([...COMBAT_VARS, ...stackIds(card), ...armIds(card)]);
    const checkCombat = (e: Expr | undefined, where: string) => {
      const refs = exprRefs(e);
      const src = refs.data.length || refs.calc.length ? sourceData(card) : null;
      for (const d of refs.data) assert.ok(hasData(src, d), `${card.file} ${where}: missing dataValue ${d}`);
      for (const c of refs.calc) assert.ok(has(src!.calculations, c), `${card.file} ${where}: missing formula ${c}`);
      for (const v of refs.vars) assert.ok(controlIds.has(v) || BUILTIN_VARS.includes(v) || combatVars.has(v), `${card.file} ${where}: unknown variable ${v}`);
      for (const s of refs.stats) assert.ok(READABLE.has(s), `${card.file} ${where}: unknown stat ${s}`);
    };
    const checkWhen = (conds: ProcCondition[] | undefined, where: string): void => {
      for (const c of conds ?? []) {
        const k = Object.keys(c)[0];
        assert.ok(CONDITIONS.has(k), `${card.file} ${where}: unknown condition ${k}`);
        if ('or' in c) {
          for (const group of c.or) checkWhen(group, `${where} (or)`);
          continue;
        }
        for (const tag of 'tag' in c ? [c.tag] : 'notTag' in c ? [c.notTag] : 'anyTag' in c ? c.anyTag : []) assert.ok(TAGS.has(tag), `${card.file} ${where}: unknown damage tag ${tag}`);
        for (const k of ['cc', 'targetHasCC', 'appliesCC']) if (k in c) assert.ok(CC_NAMES.has((c as any)[k]), `${card.file} ${where}: unknown CC ${(c as any)[k]}`);
        if ('damageClass' in c) assert.ok(c.damageClass in DAMAGE_CLASSES, `${card.file} ${where}: unknown damage class ${c.damageClass}`);
        for (const v of Object.values(c)) for (const e of [v].flat()) if (typeof e === 'object' || typeof e === 'number') checkCombat(e as Expr, `${where} (${k})`);
      }
    };
    for (const p of card.procs ?? []) {
      assert.ok(p.basis, `${card.file} ${p.name}: missing "basis"`);
      assert.ok(TRIGGER_POINTS.includes(p.on), `${card.file} ${p.name}: unknown trigger ${p.on}`);
      checkWhen(p.when, p.name);
      checkCombat(p.cooldown, `${p.name} (cooldown)`);
      for (const a of p.do) {
        const k = Object.keys(a)[0];
        assert.ok(ACTIONS.has(k), `${card.file} ${p.name}: unknown action ${k}`);
        if ('healKind' in a) {
          assert.ok('heal' in a && a.healKind === 'drain' && !a.raw && (!a.target || a.target === 'self'),
            `${card.file} ${p.name}: drain must be a self-heal with heal and shield power`);
        }
        if ('damage' in a) for (const tag of a.tags ?? []) assert.ok(TAGS.has(tag), `${card.file} ${p.name}: unknown damage tag ${tag}`);
        if ('dot' in a && a.within !== undefined) checkCombat(a.within, 'tick range');
        if ('moved' in a && a.toward !== undefined) assert.ok(a.toward >= 0);
        if ('script' in a) assert.ok(SCRIPTS[a.script], `${card.file} ${p.name}: unknown script ${a.script}`);
        if ('stacks' in a && a.control) assert.ok(controlIds.has(a.control), `${card.file} ${p.name}: no control ${a.control}`);
        if ('addToControl' in a) assert.ok(controlIds.has(a.addToControl), `${card.file} ${p.name}: no control ${a.addToControl}`);
        if ('cc' in a) assert.ok((CC_TYPES as readonly string[]).includes(a.cc), `${card.file} ${p.name}: CC ${a.cc}`);
        for (const [key, v] of Object.entries(a as ProcAction)) if (EXPR_FIELDS.has(key)) checkCombat(v as Expr, `${p.name} (${key})`);
        if ('stacks' in a) for (const v of Object.values(a.reduce ?? {})) checkCombat(v, `${p.name} (reduce)`);
      }
    }
    for (const v of card.values ?? []) {
      assert.ok(v.label && v.unit, `${card.file}: a value needs "label" and "unit"`);
      assert.ok((v.value === undefined) !== (v.range === undefined), `${card.file} ${v.label}: "value" or "range"`);
      for (const e of v.range ?? [v.value!]) checkCombat(e, `value ${v.label}`);
    }
    for (const amp of card.amps ?? []) {
      assert.ok(amp.basis, `${card.file} ${amp.name}: missing "basis"`);
      assert.ok(['additive', 'multiplicative', undefined].includes(amp.bucket), `${card.file} ${amp.name}: bucket ${amp.bucket}`);
      checkCombat(amp.value, amp.name);
      checkWhen(amp.when, amp.name);
    }

    for (const ef of card.effects ?? []) {
      const mode = ef.mode ?? 'flat';
      assert.ok(MODES.includes(mode), `${card.file} ${ef.name}: unknown mode ${mode}`);
      assert.ok(ef.basis, `${card.file} ${ef.name}: missing "basis" (how we know it works this way)`);
      const stats = ef.stat === undefined ? [] : Array.isArray(ef.stat) ? ef.stat : [ef.stat];
      if (!['adaptive', 'asMultiplier', 'asCap'].includes(mode)) assert.ok(stats.length, `${card.file} ${ef.name}: missing "stat"`);
      for (const s of stats) assert.ok(STATS.has(s), `${card.file} ${ef.name}: unknown stat ${s}`);
      for (const e of [ef.value, ef.ad, ef.ap]) check(e, ef.spell, ef.name);
      if (ef.when && typeof ef.when === 'object') for (const e of ef.when.atLeast) check(e, ef.spell, `${ef.name} (when)`);
      if (typeof ef.when === 'string') assert.ok(controlIds.has(ef.when), `${card.file} ${ef.name}: when → no control ${ef.when}`);
    }
  });
}

for (const kit of Object.values(KITS)) {
  test(`kit ${kit.alias}: hit classification`, () => {
    const spells = (loadChampion(kit.alias) as any).spells;
    for (const [id, h] of Object.entries(kit.hits)) {
      assert.ok(h.basis, `${kit.alias} ${id}: missing "basis"`);
      assert.ok(spells[id.split(':')[0]], `${kit.alias} ${id}: no ability ${id.split(':')[0]}`);
      assert.ok(['physical', 'magic', 'true', 'adaptive'].includes(h.damageType), `${kit.alias} ${id}: damage type ${h.damageType}`);
      for (const tag of h.tags ?? []) assert.ok(TAGS.has(tag) && tag !== 'ActiveSpell', `${kit.alias} ${id}: tag ${tag}`);
      if (h.cc) assert.ok((CC_TYPES as readonly string[]).includes(h.cc), `${kit.alias} ${id}: CC ${h.cc}`);
      if (h.onHit !== undefined) assert.ok(h.onHit > 0 && h.onHit <= 1, `${kit.alias} ${id}: onHit ${h.onHit}`);
    }
  });
}

test('every card computes without warnings with controls at max', () => {
  const champ = loadChampion('Jinx');
  for (const card of cards.values()) {
    const [kind, key] = card.source.split(':');
    const state = { [card.source]: Object.fromEntries((card.controls ?? []).map((c) => [c.id, 1e9])) };
    const res = computeBuild(data, cards, {
      champion: kind === 'champion' ? loadChampion(key) : champ,
      level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 },
      items: kind === 'item' ? [Number(key)] : [], runes: kind === 'rune' ? [Number(key)] : [], misc: kind === 'misc' ? [card.source] : [], summoners: kind === 'summoner' ? [Number(key)] : [], state,
    });
    assert.deepEqual(res.warnings, [], `${card.file}: ${res.warnings.join('; ')}`);
    for (const [stat, line] of Object.entries(res.stats)) assert.ok(Number.isFinite(line.total), `${card.file}: ${stat} = ${line.total}`);
  }
});
