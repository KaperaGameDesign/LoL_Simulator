// Item picker: search, stat filters as in the in-game shop, groups Legendary / Boots / Components / Basic.

import { KITS, cards, champions, data, hasT3 } from './model.js';
import { esc } from './tooltip.js';

const IMG = '/images/cdragon/pbe';
const $ = (id) => document.getElementById(id);
const items = data.items;

const isBoots = (it) => it.categories.includes('Boots');
/** Tier 3 boots: upgrades of boots (Mid quest reward). */
const isT3Boots = (it) => it.epicness === 7 && (it.from ?? []).some((id) => items[id] && isBoots(items[id]));
/** Items another item becomes (Seraph's Embrace from Archangel's Staff): not in the shop, but in the list. */
const transformed = new Set([...cards.values()].map((c) => c.transform?.into).filter(Boolean));
/** Quest upgrades not sold in the shop (Runic Compass and Bounty of Worlds from World Atlas). */
const questUpgrade = (it) => !it.inStore && !!it.specialRecipe && !!items[it.specialRecipe];
/** ARAM items the data marks as on Summoner's Rift too. */
const aram = (it) => it.name.startsWith("Guardian's ");
const shop = Object.values(items).filter((it) => it.shopSR && (it.inStore || transformed.has(it.id) || questUpgrade(it)) && it.name && !aram(it) && !it.categories.includes('Trinket') && !it.categories.includes('Consumable'));

const FILTERS = [
  ['AD', ['Damage']], ['AP', ['SpellDamage']], ['AH', ['AbilityHaste', 'CooldownReduction']], ['AS', ['AttackSpeed']],
  ['Crit', ['CriticalStrike']], ['On-hit', ['OnHit']], ['Armor pen', ['ArmorPenetration']], ['Magic pen', ['MagicPenetration']],
  ['Life steal', ['LifeSteal']], ['Omnivamp', ['SpellVamp']], ['HP', ['Health']], ['Armor', ['Armor']],
  ['MR', ['SpellBlock', 'MagicResist']], ['Mana', ['Mana']], ['Mana regen', ['ManaRegen']], ['HP regen', ['HealthRegen']],
  ['MS', ['NonbootsMovement', 'Boots']], ['Tenacity', ['Tenacity']], ['Active', ['Active']],
];
const GROUPS = [
  ['Legendary', (it) => it.epicness === 5 && !isBoots(it)],
  ['Boots', (it) => isBoots(it) || isT3Boots(it)],
  ['Components', (it) => it.epicness === 4 && !isBoots(it)],
  ['Basic and starter', (it) => ![4, 5, 7].includes(it.epicness) && !isBoots(it)],
];

let opts = null;
const active = new Set();

export function openPicker(o) {
  opts = o;
  $('pickerClear').hidden = !!o.pool || !!o.noClear;
  $('pickerClose').textContent = o.pool ? 'Done' : 'Close';
  $('pickerSearch').value = '';
  $('pickerTitle').textContent = o.title ?? `${o.colName}: ${o.bootsOnly ? 'boots slot (Bot quest)' : `item slot ${o.slot + 1}`}`;
  render();
  if (o.pool) $('pickerTitle').textContent = 'Optimizer · select items';
  $('picker').hidden = false;
  $('pickerSearch').focus();
}
const close = () => ($('picker').hidden = true);

function render() {
  const q = $('pickerSearch').value.trim().toLowerCase();
  $('pickerFilters').innerHTML = FILTERS.map(([label]) => `<button class="chip${active.has(label) ? ' on' : ''}" data-filter="${label}">${label}</button>`).join('');
  const list = shop
    // Mid quest: tier 3 boots instead of the tier 2 ones they come from; Bot quest: boots only in the boots slot
    .filter((it) => (opts.t3Boots ? !hasT3(it.id) : !isT3Boots(it)))
    .filter((it) => !opts.bootsOnly || isBoots(it) || isT3Boots(it))
    .filter((it) => !opts.noBoots || !(isBoots(it) || isT3Boots(it)))
    .filter((it) => !q || it.name.toLowerCase().includes(q))
    .filter((it) => [...active].every((f) => FILTERS.find(([l]) => l === f)[1].some((c) => it.categories.includes(c))))
    .sort((a, b) => (b.price.total ?? 0) - (a.price.total ?? 0) || a.name.localeCompare(b.name));
  $('pickerList').innerHTML = GROUPS.map(([title, fn]) => {
    const g = list.filter(fn);
    if (!g.length) return '';
    return `<div class="group"><h3>${title}</h3><div class="grid">${g.map((it) =>
      `<button data-item="${it.id}" ${opts.pool ? `aria-pressed="${opts.pool.has(it.id)}"` : ''} data-tip="item:${it.id}" data-tipcol="${opts.col}"><img src="${IMG}/items/${it.id}.png" alt="${esc(it.name)}" loading="lazy"></button>`).join('')}</div></div>`;
  }).join('') || '<p class="muted">No items match.</p>';
}

$('pickerSearch').oninput = render;
$('pickerClose').onclick = close;
$('pickerClear').onclick = () => { opts.onPick(0); close(); };
$('pickerFilters').onclick = (e) => {
  const f = e.target.closest('[data-filter]')?.dataset.filter;
  if (!f) return;
  active.has(f) ? active.delete(f) : active.add(f);
  render();
};
$('picker').onclick = (e) => {
  if (e.target.id === 'picker') return close();
  const b = e.target.closest('[data-item]');
  if (b) {
    const id = Number(b.dataset.item);
    opts.onPick(id);
    if (opts.pool) b.setAttribute('aria-pressed', opts.pool.has(id));
    else close();
  }
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('picker').hidden) close(); });

// ------------------------------------------------------------------ champion picker
const FEATURED = Object.keys(KITS).sort();
const ALL = Object.keys(champions).sort((a, b) => champions[a].name.localeCompare(champions[b].name));
let champOpts = null;

export function openChampionPicker(o) {
  champOpts = o;
  $('champSearch').value = '';
  $('champPickerTitle').textContent = `${o.colName}: champion`;
  renderChamps();
  $('champPicker').hidden = false;
  $('champSearch').focus();
}
function renderChamps() {
  const q = $('champSearch').value.trim().toLowerCase();
  const match = (a) => !q || champions[a].name.toLowerCase().includes(q);
  const btn = (a) => `<button class="champ${a === champOpts.current ? ' on' : ''}" data-champ="${a}" title="${esc(champions[a].name)}"><img src="${IMG}/champion-icons/${champions[a].id}.png" alt="" loading="lazy"><span>${esc(champions[a].name)}</span></button>`;
  const groups = [['With combat kit (abilities in fights)', FEATURED.filter(match)], ['Stats, items and basic attacks only', ALL.filter((a) => !FEATURED.includes(a) && match(a))]];
  $('champList').innerHTML = groups.filter(([, l]) => l.length).map(([t, l]) => `<div class="group"><h3>${t}</h3><div class="grid champs">${l.map(btn).join('')}</div></div>`).join('')
    || '<p class="muted">No champion matches.</p>';
}
const closeChamps = () => ($('champPicker').hidden = true);
$('champSearch').oninput = renderChamps;
$('champSearch').onkeydown = (e) => {
  if (e.key !== 'Enter') return;
  const first = $('champList').querySelector('[data-champ]');
  if (first) { champOpts.onPick(first.dataset.champ); closeChamps(); }
};
$('champClose').onclick = closeChamps;
$('champPicker').onclick = (e) => {
  if (e.target.id === 'champPicker') return closeChamps();
  const b = e.target.closest('[data-champ]');
  if (b) { champOpts.onPick(b.dataset.champ); closeChamps(); }
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('champPicker').hidden) closeChamps(); });
