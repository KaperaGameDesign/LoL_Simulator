// Column sheet (docs/UI_PLAN.md §3, rows 8, 10, 11): stats, effect values ("tooltip" values of the setup's items,
// runes and summoners, docs/UI_LISTS.md §2), abilities and basic attack, notes.

import { renderItem, renderRune, renderSpell, renderSummoner } from '/src/entities.ts';
import { attackTiming } from '/src/stats.ts';
import { abilityHaste } from '/src/combat/abilities.ts';
import { kitOf, SPELLBOOK, cards, data, effectMissing, itemIds, miscSources, runeIds, sourceIcon, sourceName } from './model.js';
import { esc } from './tooltip.js';

const IMG = '/images/cdragon/pbe';
const { items, runes, summoners } = data;

// ------------------------------------------------------------------ formatting
const PCT = new Set(['critChance', 'critDamage', 'armorPenPercent', 'magicPenPercent', 'lifeSteal', 'omnivamp', 'healShieldPower',
  'tenacity', 'slowResist', 'moveSpeedPercent', 'baseHpRegenPercent', 'baseManaRegenPercent', 'attackSpeedMultiplier', 'moveSpeedMultiplier', 'damageDelayed', 'size', 'healingReceived', 'shieldReceived',
  'damageReduction', 'attackDamageReduction', 'enemyAttackSpeed', 'critDamageTaken', 'shieldDamage']);
export const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });
export function fmt(stat, v, part = false) {
  if (stat === 'attackSpeed') return part ? `${v >= 0 ? '+' : ''}${num(v * 100)}%` : num(v, 3);
  if (stat === 'attackSpeedCap') return `cap ${num(v, 3)}`;
  if (PCT.has(stat)) return `${part && v >= 0 ? '+' : ''}${num(v * 100)}%`;
  return `${part && v >= 0 ? '+' : ''}${num(v)}`;
}
const MODE = { base: 'base', item: 'item', flat: '', adaptive: 'adaptive', convert: 'conversion', amplify: '% of total', amplifyBonus: '% of bonus', feedback: 'loop', asMultiplier: 'AS multiplier', asCap: 'AS cap' };

const ROWS = [
  ['hp', 'HP'], ['mana', 'Mana'], ['energy', 'Energy'], ['energyRegen', 'Energy Regen (per s)'], ['ad', 'Attack Damage'], ['ap', 'Ability Power'],
  ['armor', 'Armor'], ['mr', 'Magic Resist'], ['attackSpeed', 'Attack Speed'],
  ['abilityHaste', 'Ability Haste'], ['basicAbilityHaste', '… for Q, W, E'], ['ultimateAbilityHaste', '… for R'],
  ['critChance', 'Crit Chance'], ['critDamage', 'Crit Damage'], ['moveSpeed', 'Move Speed'], ['attackRange', 'Attack Range'],
  ['lethality', 'Lethality'], ['armorPenPercent', 'Armor Pen %'], ['magicPenFlat', 'Magic Pen'], ['magicPenPercent', 'Magic Pen %'],
  ['lifeSteal', 'Life Steal'], ['omnivamp', 'Omnivamp'], ['healShieldPower', 'Heal and Shield Power'],
  ['tenacity', 'Tenacity'], ['slowResist', 'Slow Resist'], ['hpRegen', 'HP Regen (per s)'], ['manaRegen', 'Mana Regen (per s)'],
  ['itemHaste', 'Item Haste'], ['summonerHaste', 'Summoner Spell Haste'], ['size', 'Size'],
];
export { ROWS, PCT };
/** The in-game stat panel (UI_PLAN §3 row 8). */
const BASIC = [['ad', 'AD'], ['ap', 'AP'], ['armor', 'Armor'], ['mr', 'MR'], ['attackSpeed', 'AS'], ['abilityHaste', 'AH'], ['critChance', 'Crit'], ['moveSpeed', 'MS']];

const openRows = [new Set(), new Set()];

// ------------------------------------------------------------------ render
export function renderSheet(i, col, comp) {
  if (!comp) return '';
  return statsCard(i, col, comp)
    + `<details class="fold" data-panel="effects"><summary>Item & rune effects</summary>${effectsCard(col, comp)}</details>`
    + `<details class="fold" data-panel="abilities"><summary>Abilities & basic attack</summary>${abilitiesCard(i, col, comp)}</details>`
    + notesCard(col, comp);
}

function statsCard(i, col, comp) {
  const { res, ch } = comp;
  const st = (s) => res.stats[s]?.total ?? 0;
  const manaless = ch.stats.resource.type !== 0;
  const panel = `<button class="statpanel" data-act="expandStats" title="${col.expandStats ? 'Collapse' : 'All stats and where they come from'}">${BASIC.map(([s, l]) => `<div><span class="muted">${l}</span><b>${fmt(s, st(s))}</b></div>`).join('')}
    <span class="chev">${col.expandStats ? '▴ less' : '▾ all stats'}</span></button>`;
  let table = '';
  if (col.expandStats) {
    const rows = ROWS.filter(([s]) => ['hp', 'ad', 'ap', 'armor', 'mr', 'attackSpeed', 'abilityHaste', 'critChance', 'moveSpeed', 'attackRange'].includes(s) || (s === 'mana' && !manaless) || Math.abs(st(s)) > 1e-9);
    table = `<table class="stats"><tr><th>Stat</th><th>Value</th><th>Base</th><th>Bonus</th></tr>${rows.map(([s, label]) => {
      const l = res.stats[s] ?? { base: 0, bonus: 0, total: 0, parts: [] };
      const open = openRows[i].has(s);
      const head = `<tr class="stat" data-act="statRow" data-stat="${s}"><td>${open ? '▾' : '▸'} ${label}</td><td class="total">${fmt(s, l.total)}</td><td>${l.base ? fmt(s, l.base) : ''}</td><td>${l.bonus ? fmt(s, l.bonus, true) : ''}</td></tr>`;
      if (!open) return head;
      const parts = l.parts.map((p) => `<tr class="parts"><td colspan="3">${esc(p.label)}${MODE[p.mode] ? `<span class="tag">${MODE[p.mode]}</span>` : ''}${p.stat !== s && !['attackSpeedMultiplier', 'attackSpeedCap'].includes(p.stat) ? `<span class="tag">${p.stat}</span>` : ''}</td><td><b>${fmt(p.stat, p.value, p.mode !== 'base')}</b></td></tr>`);
      return head + (parts.join('') || '<tr class="parts"><td colspan="4">no contributions</td></tr>');
    }).join('')}</table>`;
  }
  return `<div class="card"><h2>Stats
      <label class="small right" title="Max stacks and every combat condition on: Unflinching under CC, Revitalize below 40% HP, Blackfire Torch's burning targets, Conqueror, Lethal Tempo…"><input type="checkbox" data-act="combatStats" ${col.combatStats ? 'checked' : ''}> in-combat stats (max stacks and conditions)</label></h2>
    ${col.combatStats ? '<p class="small muted">In-combat stats: every stack at max and every combat condition on (Unflinching under CC, Revitalize below 40% HP, Blackfire Torch\'s AP for burning targets…).</p>' : ''}
    ${panel}${table}</div>`;
}

/** Sources of the setup shown in effect values: items, runes, summoners (and Spellbook ones), Misc. */
function setupSources(col) {
  const out = [];
  const seen = new Set();
  const add = (k) => { if (!seen.has(k)) { seen.add(k); out.push(k); } };
  itemIds(col).forEach((id) => id && add(`item:${id}`));
  runeIds(col).filter((id) => id < 5000 || id > 5999).forEach((id) => add(`rune:${id}`));
  [...col.summoners, ...col.spellbook].forEach((id) => id && add(`summoner:${id}`));
  miscSources(col).forEach(add);
  return out;
}
function rendered(key, sheet) {
  const [kind, id] = key.split(':');
  try {
    if (kind === 'item' && items[id]) return renderItem(data, items[id], sheet);
    if (kind === 'rune' && runes.perks[id]) return renderRune(data, runes.perks[id], sheet);
    if (kind === 'summoner' && summoners[id]) return renderSummoner(data, summoners[id], sheet);
  } catch {
    return null;
  }
  return null;
}

const STAT_SHORT = { ad: 'AD', ap: 'AP', hp: 'HP', mr: 'MR', attackSpeed: 'AS', abilityHaste: 'AH', critChance: 'crit', moveSpeed: 'MS', moveSpeedFlat: 'MS', moveSpeedPercent: 'MS', armor: 'armor', mana: 'mana', lethality: 'lethality', ultimateHaste: 'ultimate haste', basicHaste: 'basic ability haste', lifeSteal: 'life steal', omnivamp: 'omnivamp', healShieldPower: 'heal and shield power', healingReceived: 'healing received', shieldReceived: 'shields received', itemHaste: 'item haste', summonerHaste: 'summoner haste', missingManaRestore: 'missing mana per s', moveSpeedMultiplier: 'MS (multiplicative)', damageDelayed: 'of damage taken over 3 s', size: 'size', manaRegen: 'mana a second', manaHealInstead: 'HP a second instead of mana', attackBlock: 'less damage per attack', attackDamageReduction: 'less damage from attacks', damageReduction: 'less champion damage', enemyAttackSpeed: 'attacker\'s AS', critDamageTaken: 'crit damage taken', shieldDamage: 'damage to shields', immobilizeHaste: 'AH (immobilizing abilities)', energizedRange: 'Energized attack range' };
const DROP = new Set(['Tooltip', 'TT', 'Calc', 'Calculation']);
/** Formula names from the game files as words: "TooltipTrueDamageCalculation" -> "True damage", "MSBonusSplit" -> "MS bonus split". */
function humanize(name) {
  const words = (name.match(/[A-Z]+(?![a-z])|[A-Z][a-z]*|[a-z]+|\d+/g) ?? [name]).filter((w) => !DROP.has(w));
  const out = words.map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase())).join(' ');
  return out.charAt(0).toUpperCase() + out.slice(1);
}
const short = (v) => num(v, Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0);
const chip = (label, value, cls = '') => `<span class="val ${cls}">${label ? `${esc(label)} ` : ''}<b>${value}</b></span>`;
/**
 * The tooltip's own computed numbers (formulas), as chips: what a source or ability does at the current stats.
 * `shown`: stat values already on chips (Manamune's Awe AD): a formula with the same value is not repeated.
 */
function calcChips(r, shown = []) {
  const seen = new Set();
  const same = (v) => shown.some((x) => Math.abs(x - v) < 0.05 + 1e-3 * Math.abs(v));
  return (r?.placeholders ?? []).filter((p) => p.source === 'calc' && p.value && !same(p.value) && !seen.has(p.name) && seen.add(p.name))
    .map((p) => chip(humanize(p.name), esc(p.text))).join('');
}
const UNIT = { magic: ['magic', 'mag'], physical: ['physical', 'phys'], true: ['true', 'tru'], s: ['s', ''], '%': ['%', ''], mana: ['mana', ''], heal: ['heal', 'heal'], shield: ['shield', 'shield'] };

/**
 * Current values of a setup source as chips: what its card computes (proc damage, cooldown, amplifiers), the stats it
 * adds through effects (conversions, conditions), or else the tooltip's computed numbers. '' when it only gives stats.
 */
export function valueChips(key, comp) {
  const out = [];
  const src = sourceName(key);
  // "Arcane Comet cooldown" under Arcane Comet reads "cooldown"
  const own = (label) => (label === src ? '' : label.startsWith(`${src} `) ? label.slice(src.length + 1) : label);
  const parts = new Map();
  // a rate the card's own values already show in words (Manaflow Band: 1% every 5 s)
  for (const p of comp.res.parts.filter((x) => x.source === key && x.mode !== 'item' && x.value && x.stat !== 'missingManaRestore')) {
    const name = p.label.includes(': ') ? p.label.split(': ').slice(1).join(': ') : '';
    const k = `${name}|${p.stat}`;
    parts.set(k, { name, stat: p.stat, value: (parts.get(k)?.value ?? 0) + p.value });
  }
  for (const p of parts.values()) out.push(chip(own(p.name), `${fmt(p.stat, p.value, true)} ${esc(STAT_SHORT[p.stat] ?? p.stat)}`));
  const vals = comp.values?.get(key) ?? [];
  for (const v of vals) {
    const [unit, cls] = UNIT[v.unit] ?? [v.unit, ''];
    const range = Math.abs(v.max - v.min) > 1e-6 ? `${short(v.min)}–${short(v.max)}` : short(v.max);
    out.push(chip(own(v.label), `${range}${unit === '%' ? '%' : unit === 's' ? ' s' : ` ${unit}`}${v.note ? ` <i>${esc(v.note)}</i>` : ''}`, cls));
  }
  const [kind, id] = key.split(':');
  if (!vals.length) out.push(calcChips(rendered(key, comp.res.sheet), [...parts.values()].map((p) => p.value)));
  if (kind === 'summoner' && !vals.some((v) => v.unit === 's')) {
    const cd = summoners[id]?.cooldown?.[1] ?? summoners[id]?.cooldown?.[0];
    if (cd) out.push(chip('cooldown', `${num(cd, 0)} s`));
  }
  return out.join('');
}

function effectsCard(col, comp) {
  const rows = setupSources(col).map((key) => {
    const chips = valueChips(key, comp);
    const [kind, id] = key.split(':');
    const missing = kind === 'item' ? effectMissing(id) : kind === 'rune' && !cards.has(key) && id !== String(SPELLBOOK);
    if (!chips && !missing) return '';
    const icon = sourceIcon(key);
    return `<div class="effrow"><span class="effname" ${['item', 'rune', 'summoner'].includes(kind) ? `data-tip="${key}"` : ''}>${icon ? `<img class="icon tiny" src="${icon}" alt="">` : ''}${esc(sourceName(key))}</span>
      ${missing ? '<span class="tag warn">effect not modeled yet</span>' : ''}${chips}</div>`;
  }).join('');
  return `<div class="card"><h2>Effect values <span class="muted small">at the current stats; hover a name for its description</span></h2>
    ${rows || '<p class="muted small">Nothing in the setup does more than give stats.</p>'}</div>`;
}

function abilitiesCard(i, col, comp) {
  const { res, ch } = comp;
  const st = (s) => res.stats[s]?.total ?? 0;
  const rows = ['P', 'Q', 'W', 'E', 'R'].map((k) => {
    const ab = ch.spells[k];
    const spell = ab?.spells?.[ab.root];
    if (!spell) return '';
    const rank = k === 'P' ? 1 : col.ranks[k] ?? 0;
    const shown = Math.max(rank, 1);
    const kit = kitOf(ch.alias);
    const haste = abilityHaste(kit, k, st);
    // A root spell with no cooldown table keeps it on a subspell (Locke E).
    const cd = spell.cooldown?.[shown] ?? Object.values(ab.spells).map(x => x.cooldown?.[shown]).find(x => x > 0);
    let r = null;
    try { r = renderSpell(data, spell, shown, res.sheet); } catch { r = null; }
    const preview = kit?.preview?.(k, res.sheet.bonus.attackSpeed ?? 0, key => {
      const value = spell.dataValues?.[key];
      return Array.isArray(value) ? value[shown] : value;
    });
    const cast = preview?.cast ?? (kit?.ui?.instant?.includes(k) ? 0 : spell.mCastTime ?? spell.spellCastTime);
    const reach = preview?.range ?? spell.castRange?.[shown];
    const facts = k === 'P' ? '' : [
      spell.mMaxAmmo?.[shown] > 1 && spell.mAmmoRechargeTime?.[shown] ? chip('charges', `${spell.mMaxAmmo[shown]} · ${num(spell.mAmmoRechargeTime[shown] * 100 / (100 + st('basicAbilityHaste')), 2)} s each`) : '',
      cd ? chip('CD', `${num(cd * 100 / (100 + haste), 2)} s`) : '',
      spell.cost?.[shown] ? chip(ch.stats.resource.type === 1 ? 'energy' : kit?.rules?.[k]?.costOnAttack ? 'cost per attack' : 'cost', num(kit?.manaCost?.({ sheet: res.sheet }, k) ?? spell.cost[shown], 0)) : '',
      Number.isFinite(cast) ? chip('cast', `${num(cast, 3)} s`) : '',
      Array.isArray(reach) ? chip('range', reach.join('–')) : reach && reach < 20000 ? chip('range', num(reach, 0)) : '',
    ].join('');
    return `<div class="effrow${rank ? '' : ' muted'}"><span class="effname" data-tip="spell:${i}:${k}"><img class="icon tiny" src="${IMG}/abilities/${ch.alias}_${k}.png" alt="" onerror="this.remove()"><b>${k}</b>&nbsp;${esc(spell.name ?? '')}</span>
      ${k !== 'P' ? `<span class="muted small">rank ${rank}${rank ? '' : ' (not learned, rank 1 values)'}</span>` : ''}${calcChips(r)}${facts}</div>`;
  }).join('');
  const as = st('attackSpeed');
  const timing = attackTiming(ch, as, kitOf(ch.alias)?.attackWindup?.(res.sheet.level));
  const crit = Math.min(1, st('critChance'));
  const ad = st('ad');
  const ba = `<div class="effrow"><span class="effname"><b>Basic attack</b></span>${chip('AD', num(ad))}${chip('avg with crit', num(ad * (1 + crit * (st('critDamage') - 1))))}
    ${chip('attack time', `${num(timing.attackTime, 3)} s`)}${chip('windup', `${num(timing.windupTime, 3)} s`)}${chip('range', num(st('attackRange'), 0))}</div>`;
  return `<div class="card"><h2>Abilities and basic attack <span class="muted small">before resistances · hover for details</span></h2>${rows}${ba}</div>`;
}

function notesCard(col, comp) {
  const notes = comp.res.warnings.map((w) => `<li class="warn">${esc(w)}</li>`);
  const ch = comp.ch;
  if (!cards.has(`champion:${ch.alias}`)) notes.push(`<li>${esc(ch.name)}: no champion card yet (passive effects not in the sheet).</li>`);
  for (const key of new Set([`champion:${ch.alias}`, ...setupSources(col)])) {
    for (const ef of cards.get(key)?.effects ?? []) if (ef.note) notes.push(`<li>${esc(sourceName(key))}, ${esc(ef.name)}: ${esc(ef.note)}</li>`);
  }
  if (!notes.length) return '';
  return `<div class="card"><details><summary><h2 class="inline">Notes (${notes.length})</h2></summary><ul class="small">${notes.join('')}</ul></details></div>`;
}

// ------------------------------------------------------------------ events
export function handleSheet(e, i, col) {
  const el = e.target.closest('[data-act]');
  if (!el) return false;
  const act = el.dataset.act;
  if (e.type === 'click' && act === 'statRow') {
    const s = el.dataset.stat;
    openRows[i].has(s) ? openRows[i].delete(s) : openRows[i].add(s);
    return true;
  }
  if (e.type === 'click' && act === 'expandStats') { col.expandStats = !col.expandStats; return true; }
  if (e.type === 'input' && act === 'combatStats') { col.combatStats = e.target.checked; return true; }
  return false;
}
