// Hover cards: the full description of an item, rune, summoner or ability at the column's current stats.
// Elements ask for one with data-tip="item:3089" | "rune:8229" | "summoner:14" | "spell:<column>:<slot>".

import { renderItem, renderRune, renderSpell, renderSummoner } from '/src/entities.ts';
import { cards, data, effectMissing } from './model.js';
import { esc, tooltipHtml } from './tooltip.js';
import { valueChips } from './sheet.js';

const IMG = '/images/cdragon/pbe';
const { items, runes, summoners } = data;
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });

/** The column an element belongs to: data-tipcol (picker), else the column or fight panel it sits in. */
function columnOf(el) {
  const c = el.dataset.tipcol ?? el.closest('[data-col]')?.dataset.col ?? el.closest('.column')?.id?.replace('col', '');
  return c === undefined || c === '' ? 0 : Number(c);
}

/** Tooltip text without its first line when that only repeats the name. */
function safe(fn, name = '') {
  try {
    const t = fn()?.text ?? '';
    return name && t.trimStart().startsWith(`${name}\n`) ? t.trimStart().slice(name.length + 1) : t;
  } catch (e) {
    return `(tooltip error: ${e.message})`;
  }
}

export function tipHtml(tip, el, S, comps) {
  const [kind, a, b] = tip.split(':');
  if (kind === 'spell') return spellTip(comps[Number(a)], S.cols[Number(a)], b);
  const comp = comps[columnOf(el)];
  const sheet = comp?.res.sheet;
  const values = comp ? valueChips(`${kind}:${a}`, comp) : '';
  if (kind === 'item') {
    const it = items[a];
    if (!it) return null;
    const text = sheet ? safe(() => renderItem(data, it, sheet), it.name) : '';
    return `<div class="hc-head"><img src="${IMG}/items/${a}.png" alt=""><div><b>${esc(it.name)}</b><div class="muted small">${it.price.total ?? '?'} g</div></div></div>
      ${values ? `<div class="hc-values">${values}</div>` : ''}
      ${text ? `<div class="tooltip">${tooltipHtml(text)}</div>` : ''}
      ${effectMissing(a) ? '<div class="small warn">Its passive or active is not modeled yet: the sheet counts only its stats.</div>' : ''}
      ${(cards.get(`item:${a}`)?.notModeled ?? []).map((n) => `<div class="small warn">Not modeled: ${esc(n)}</div>`).join('')}`;
  }
  if (kind === 'rune') {
    const pk = runes.perks[a];
    if (!pk) return null;
    const text = sheet ? safe(() => renderRune(data, pk, sheet), pk.name) : '';
    return `<div class="hc-head"><img src="${IMG}/perks/${a}.png" alt=""><div><b>${esc(pk.name)}</b></div></div>
      ${values ? `<div class="hc-values">${values}</div>` : ''}
      ${text ? `<div class="tooltip">${tooltipHtml(text)}</div>` : ''}
      ${!cards.has(`rune:${a}`) && Number(a) < 5000 ? '<div class="small warn">No effect card: not counted in the sheet or the fight.</div>' : ''}`;
  }
  if (kind === 'summoner') {
    const sp = summoners[a];
    if (!sp) return null;
    const text = sheet ? safe(() => renderSummoner(data, sp, sheet), sp.name) : sp.description ?? '';
    const cd = sp.cooldown?.[1] ?? sp.cooldown?.[0];
    return `<div class="hc-head"><img src="${IMG}/summoner-spells/${a}.png" alt=""><div><b>${esc(sp.name)}</b>${cd ? `<div class="muted small">cooldown ${num(cd, 0)} s</div>` : ''}</div></div>
      ${values ? `<div class="hc-values">${values}</div>` : ''}
      ${text ? `<div class="tooltip">${tooltipHtml(text)}</div>` : ''}`;
  }
  return null;
}

function spellTip(comp, col, slot) {
  if (!comp) return null;
  const ab = comp.ch.spells[slot];
  const spell = ab?.spells?.[ab.root];
  if (!spell) return null;
  const rank = slot === 'P' ? 1 : Math.max(1, col.ranks[slot] ?? 0);
  const text = safe(() => renderSpell(data, spell, rank, comp.res.sheet), spell.name);
  return `<div class="hc-head"><img src="${IMG}/abilities/${comp.ch.alias}_${slot}.png" alt="" onerror="this.remove()"><div><b>${slot} ${esc(spell.name ?? '')}</b>
    ${slot !== 'P' ? `<div class="muted small">rank ${col.ranks[slot] ?? 0}${col.ranks[slot] ? '' : ' (not learned: rank 1 shown)'}</div>` : ''}</div></div>
    <div class="tooltip">${tooltipHtml(text)}</div>`;
}
