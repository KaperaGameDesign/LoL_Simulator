// Glue between the page state and the engine (engine/src): game data, a column's build input and its fight scenario.
// All the math stays in the engine; this file only decides which values the page passes in.

import { presets, presetResolver } from '/src/target-presets.ts';
import { computeBuild } from '/src/build.ts';
import { KITS } from '/src/combat/kits/index.ts';
import { Sim, emptyKit } from '/src/combat/sim.ts';
import { effectValues } from '/src/combat/display.ts';
import { maxRank as kitMaxRank } from '/src/lane.ts';

// The published site loads this module as model.js?v=<build>. Data requests carry the same version, so they
// never come from a cache older than the code.
const VERSION = new URL(import.meta.url).search;
const getJson = (u) => fetch(u + VERSION).then((r) => (r.ok ? r.json() : null));

// ------------------------------------------------------------------ data
const [meta, items, runes, champions, cardList, summoners, strings] = await Promise.all(
  ['/data/meta.json', '/data/items.json', '/data/runes.json', '/data/champions.json', '/effects.json', '/data/summoners.json', '/data/strings.json'].map(getJson),
);
export const data = { meta, items, runes, strings, summoners };
export const cards = new Map(cardList.map((c) => [c.source, c]));
export { champions, KITS };
const resolvePreset = presetResolver(champions, data);
export function targetFor(col, t) {
  if (Object.hasOwn(presets, t.preset)) return resolvePreset(t.preset, col.level, itemIds(col));
  return { hp: t.hp, bonusHp: Math.min(t.bonusHp ?? 0, t.hp ?? 0), armor: t.armor, mr: t.mr, shield: t.shield ?? 0 };
}

const champCache = new Map();
const burstCache = new Map();
/** Loads a champion and its burst combos (the engine wants them synchronously). */
export async function preload(alias) {
  if (!alias) return;
  if (!champCache.has(alias)) champCache.set(alias, await getJson(`/data/champions/${alias}.json`));
  if (!burstCache.has(alias)) burstCache.set(alias, (await getJson(`/presets/burst/${alias}.json`)) ?? []);
}
export const champion = (alias) => champCache.get(alias);
export const bursts = (alias) => burstCache.get(alias) ?? [];

// ------------------------------------------------------------------ runes
export const styles = runes.styles;
export const styleOf = (id) => styles.find((s) => s.id === id);
const regularRows = (st) => st.slots.filter((sl) => sl.type === 'kMixedRegularSplashable');
export const shardRows = () => styles[0].slots.filter((sl) => sl.type === 'kStatMod');

/** Rune ids (as in scenarios) -> the page's rune state: trees and rows found from the data. */
export function runesFromIds(ids) {
  const out = { primary: 8000, perks: [null, null, null, null], secondary: 8100, secondaryPerks: [], shards: [null, null, null] };
  const keystone = ids.find((id) => styles.some((s) => s.slots[0].perks.includes(id)));
  const primary = styles.find((s) => s.slots[0].perks.includes(keystone)) ?? styles[0];
  out.primary = primary.id;
  out.perks[0] = keystone ?? null;
  const shards = shardRows();
  let shardRow = 0;
  for (const id of ids) {
    if (id === keystone) continue;
    const row = regularRows(primary).findIndex((sl) => sl.perks.includes(id));
    if (row >= 0) { out.perks[row + 1] = id; continue; }
    const sec = styles.find((s) => s.id !== primary.id && regularRows(s).some((sl) => sl.perks.includes(id)));
    if (sec) {
      out.secondary = sec.id;
      out.secondaryPerks.push({ row: regularRows(sec).findIndex((sl) => sl.perks.includes(id)), id });
      continue;
    }
    while (shardRow < 3 && !shards[shardRow].perks.includes(id)) shardRow++;
    if (shardRow < 3) out.shards[shardRow++] = id;
  }
  if (out.secondary === out.primary) out.secondary = styles.find((s) => s.id !== out.primary).id;
  return out;
}
/** Items in use: 6 slots, plus the boots slot with the Bot quest. */
export const itemIds = (col) => col.items.slice(0, col.quest && col.role === 'bot' ? 7 : 6);

// ------------------------------------------------------------------ role quest boots (📖 wiki Role Quests)
const isBootsItem = (id) => !!items[id]?.categories.includes('Boots');
/** Tier 3 boots: made from one pair of tier 2 boots (Mid quest). */
const t2Of = (id) => (items[id]?.epicness === 7 && items[id].from?.length === 1 && isBootsItem(items[id].from[0]) ? items[id].from[0] : 0);
const T3_OF = new Map(Object.values(items).filter((it) => t2Of(it.id)).map((it) => [t2Of(it.id), it.id]));
export const hasT3 = (id) => T3_OF.has(id);
export const isAnyBoots = (id) => isBootsItem(id) || !!t2Of(id);

/**
 * Role quest boots in a column: the Mid quest upgrades tier 2 boots to their tier 3 (unchecked: back to tier 2); the Bot
 * quest moves boots to the boots slot (index 6; unchecked: back to a free slot).
 */
export function questBoots(col) {
  const mid = col.quest && col.role === 'mid';
  const bot = col.quest && col.role === 'bot';
  col.items = col.items.map((id) => (id ? (mid ? T3_OF.get(id) : t2Of(id)) || id : id));
  const main = col.items.slice(0, 6).findIndex((id) => id && isAnyBoots(id));
  if (bot && main >= 0 && !col.items[6]) [col.items[6], col.items[main]] = [col.items[main], 0];
  const free = col.items.slice(0, 6).findIndex((id) => !id);
  if (!bot && col.items[6] && free >= 0) [col.items[free], col.items[6]] = [col.items[6], 0];
}
export const runeIds = (col) => [...col.perks, ...col.secondaryPerks.map((p) => p.id), ...col.shards].filter(Boolean);
export { regularRows };

// ------------------------------------------------------------------ level and ranks
export const SLOTS = ['Q', 'W', 'E', 'R'];
export const SPELLBOOK = 8360;
export const TRIPLE_TONIC = 8313;
export const maxLevel = (col) => (col.quest && col.role === 'top' ? 20 : 18);
/** Skill points: one per level; Triple Tonic's Elixir of Skill adds one from level 9, never past 18 (📖 wiki). */
const freeRanks = (alias) => KITS[alias]?.freeRanks ?? {};
const freePoints = (col) => Object.values(freeRanks(col.champion)).reduce((a, b) => a + b, 0);
export const skillPoints = (col) => Math.min(18, col.level + (col.level >= 9 && runeIds(col).includes(TRIPLE_TONIC) ? 1 : 0)) + freePoints(col);
/** `alias` adds the ranks a champion starts with (Karma's Mantra). */
export const maxRank = (slot, level, alias) => kitMaxRank(KITS[alias], slot, level);
/** A usual order: R when possible, Q, W, E one point each, then max Q, then W, then E. */
export function autoRanks(col) {
  const level = col.level;
  const r = { Q: 0, W: 0, E: 0, R: maxRank('R', level, col.champion) };
  let left = skillPoints(col) - r.R;
  for (const k of ['Q', 'W', 'E']) if (left > 0) { r[k]++; left--; }
  for (const k of ['Q', 'W', 'E']) {
    const add = Math.min(left, maxRank(k, level, col.champion) - r[k]);
    r[k] += add;
    left -= add;
  }
  return r;
}
export function rankProblems(col) {
  const out = [];
  const spent = SLOTS.reduce((s, k) => s + (col.ranks[k] ?? 0), 0);
  if (spent > skillPoints(col)) out.push(`Ability ranks (${spent}) exceed the skill points at level ${col.level} (${skillPoints(col)}).`);
  for (const k of SLOTS) if ((col.ranks[k] ?? 0) > maxRank(k, col.level, col.champion)) out.push(`${k} rank ${col.ranks[k]} is above the max at level ${col.level} (${maxRank(k, col.level, col.champion)}).`);
  return out;
}

// ------------------------------------------------------------------ misc (docs/UI_LISTS.md §3)
export const ELIXIRS = [2138, 2139, 2140];
export function miscSources(col) {
  const m = col.misc;
  const out = [];
  if (m.red) out.push('misc:red');
  if (m.blue) out.push('misc:blue');
  const dragons = col.inputs['misc:dragons'] ?? {};
  if (Object.values(dragons).some(Boolean)) out.push('misc:dragons');
  if (m.elder) out.push('misc:elder');
  if (m.baron) out.push('misc:baron');
  if ((col.inputs['misc:cinders']?.cinders ?? 0) > 0) out.push('misc:cinders');
  if (m.elixir) out.push(`item:${m.elixir}`);
  if (m.force && runeIds(col).includes(TRIPLE_TONIC)) out.push('item:2152');
  return out;
}

// ------------------------------------------------------------------ build
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Game state (setup inputs) default, D2: max stacks; uiDefault where there is no max or another usual value (L2). */
export function gameDefault(cv) {
  const c = cv.control;
  if (c.uiDefault !== undefined) return c.uiDefault;
  if (c.type === 'toggle') return !!c.default;
  return finite(cv.max) ? cv.max : (c.default ?? 0);
}
/** Combat state at full stacks (in-combat stats view, pre-stacked fight start). */
export function combatFull(cv) {
  const c = cv.control;
  if (c.combatMax !== undefined) return c.combatMax;
  if (c.type === 'toggle') return true;
  return finite(cv.max) ? cv.max : (c.default ?? 0);
}

function baseInput(col) {
  return {
    champion: champion(col.champion), level: col.level, ranks: col.ranks, items: itemIds(col), runes: runeIds(col),
    minute: col.misc.minute, misc: miscSources(col), quest: col.quest && col.role ? col.role : undefined,
    summoners: col.summoners.filter(Boolean),
  };
}

/**
 * Game state of a column: every game-state control at the user's value or its default. Two passes, because a control's
 * max can depend on the build (Biscuits on the minute, Glory on the item).
 */
function gameState(col, input) {
  const first = computeBuild(data, cards, { ...input, state: col.inputs });
  const state = {};
  for (const cv of first.controls) {
    if (cv.control.combat) continue;
    const v = col.inputs[cv.source]?.[cv.control.id];
    // Misc fields are explicit (0 dragons unless set); setup inputs default to max (D2)
    const def = cv.source.startsWith('misc:') ? cv.control.default ?? 0 : gameDefault(cv);
    (state[cv.source] ??= {})[cv.control.id] = v ?? def;
  }
  return { state, controls: first.controls };
}
// Resolve limits using the champion, level and ranged/melee context, even for unequipped items.
export function poolControls(col, pool, kind = 'item') {
  if (!champion(col.champion)) return [];
  const ids = [...pool].filter(id => cards.get(kind + ':' + id)?.controls?.some(c => !c.combat && !c.internal));
  if (!ids.length) return [];
  const input = { ...baseInput(col), [kind === 'item' ? 'items' : 'runes']: ids };
  const { controls, state } = gameState(col, input);
  return controls.filter(cv => !cv.control.combat && cv.source.startsWith(kind + ':') &&
    ids.includes(Number(cv.source.split(':')[1]))).map(cv => ({
      ...cv, initial: state[cv.source][cv.control.id],
      upgrade: cards.get(cv.source)?.transform?.control === cv.control.id ? cards.get(cv.source).transform.into : null,
    }));
}
const merge = (a, b) => {
  const out = structuredClone(a);
  for (const [src, v] of Object.entries(b)) out[src] = { ...out[src], ...v };
  return out;
};

/** Stats, controls and current effect values of a column (target: the page's target dummy). null without a champion. */
export function computeColumn(col, target = {}, { preview = true } = {}) {
  if (!col.champion || !champion(col.champion)) return null;
  const input = baseInput(col);
  const { state, controls } = gameState(col, input);
  const combat = {};
  if (col.combatStats) for (const cv of controls) if (cv.control.combat) (combat[cv.source] ??= {})[cv.control.id] = combatFull(cv);
  const full = { ...input, state: merge(state, combat), inCombat: !!col.combatStats };
  const res = computeBuild(data, cards, full);
  let values = new Map();
  if (preview) try {
    values = effectValues(new Sim(data, cards, full, emptyKit(col.champion), targetFor(col, target)));
  } catch (e) {
    console.error(e);
  }
  return {
    ch: input.champion, input, res, state, values,
    game: res.controls.filter((c) => !c.control.combat),
    combat: res.controls.filter((c) => c.control.combat),
  };
}

/** Pre-stacked fight start (UI_LISTS §1.5): the value of each combat-state control, default full. */
export const prestackValue = (col, cv) => col.prestackValues[cv.source]?.[cv.control.id] ?? combatFull(cv);

// ------------------------------------------------------------------ fight
export const kitOf = (alias) => KITS[alias];
export const defaultPriority = (alias) => KITS[alias]?.priority?.slice() ?? (KITS[alias] ? ['R', 'E', 'W', 'Q', 'AA'] : ['AA']);

/** The fight scenario of a column (docs/UI_PLAN.md §4). null when the column cannot fight. */
export function scenarioFor(col, S, computed) {
  if (!computed) return null;
  let state = computed.state;
  const pre = {};
  for (const cv of computed.combat) {
    if (cv.control.assume) (pre[cv.source] ??= {})[cv.control.id] = !!col.assume?.[cv.source]?.[cv.control.id];
    else if (col.prestack) (pre[cv.source] ??= {})[cv.control.id] = prestackValue(col, cv);
  }
  state = merge(state, pre);
  const t = S.target;
  const sc = {
    name: col.champion, champion: col.champion, level: col.level, ranks: col.ranks, items: itemIds(col), runes: runeIds(col),
    state, minute: col.misc.minute, misc: miscSources(col), quest: computed.input.quest, summoners: computed.input.summoners,
    target: targetFor(col, t), distance: S.autoDistance ? undefined : t.distance, crit: S.crit, autoActives: S.autoActives !== false,
    movement: S.movement, reactionMs: S.reactionMs, primaryOnly: true, assumeNearby: S.assumeNearby,
    marginal: true, grievous: !!S.grievous?.self, allyGrievous: !!S.grievous?.ally,
    abilitiesHealAlly: !!col.abilitiesHealAlly && reactsToAllyHeals(col),
  };
  if (S.mode === 'sustained') return { ...sc, attackMode: col.attackMode, priority: col.priority ?? defaultPriority(col.champion), seconds: S.seconds };
  if (S.mode === 'burst') {
    const list = bursts(col.champion);
    const preset = list.find((p) => p.name === col.burst) ?? list[0];
    return preset ? { ...sc, burst: preset.name } : null;
  }
  return { ...sc, timeline: col.rotation, combatStart: col.combatStart ?? undefined };
}

export const deps = { data, cards, kits: KITS, loadChampion: champion, loadBurst: bursts };

/** The column has an item that reacts to healing or shielding an ally (Staff of Flowing Water, Ardent Censer, Echoes of Helia…). */
export function reactsToAllyHeals(col) {
  return itemIds(col).some((id) => cards.get(`item:${id}`)?.procs?.some((p) => p.on === 'allyHealed'));
}

// ------------------------------------------------------------------ names
export function sourceName(key) {
  const [kind, id] = key.split(':');
  if (kind === 'item') return items[id]?.name ?? key;
  if (kind === 'rune') return runes.perks[id]?.name ?? key;
  if (kind === 'summoner') return summoners[id]?.name ?? key;
  if (kind === 'champion') return champions[id]?.name ?? id;
  return cards.get(key)?.name ?? key;
}
/** An item without an effect card whose tooltip has a passive or an active: its effect is not modeled. */
export function effectMissing(id) {
  if (cards.has(`item:${id}`)) return false;
  const t = strings[items[id]?.tooltip?.key?.toLowerCase()] ?? '';
  return /<(passive|active)>/i.test(t);
}
export function sourceIcon(key) {
  const [kind, id] = key.split(':');
  const IMG = '/images/cdragon/pbe';
  if (kind === 'item') return `${IMG}/items/${id}.png`;
  if (kind === 'rune') return `${IMG}/perks/${id}.png`;
  if (kind === 'summoner') return `${IMG}/summoner-spells/${id}.png`;
  return null;
}
