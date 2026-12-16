// Column setup (docs/UI_PLAN.md §3, rows 1–7 and 9): champion, level, ranks, role and quest, items, runes, summoners,
// the extra inputs under each part (game state, docs/UI_LISTS.md §1) and Misc (§3).

import {
  ELIXIRS, KITS, SLOTS, effectMissing, itemIds, questBoots, SPELLBOOK, TRIPLE_TONIC, autoRanks, cards, data, maxLevel, maxRank, rankProblems,
  regularRows, runeIds, shardRows, styleOf, styles,
} from './model.js';
import { ROLES } from './state.js';
import { esc } from './tooltip.js';
import { openChampionPicker, openPicker } from './picker.js';
import { stepper } from './ui.js';

export const COL_NAMES = ['Build A', 'Build B'];

const IMG = '/images/cdragon/pbe';
const { items, runes, summoners } = data;
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: d });

const SR_SUMMONERS = Object.values(summoners).filter((s) => s.gameModes.includes('CLASSIC'));

// ------------------------------------------------------------------ shared: a control input
export function controlInput(cv, value, attrs) {
  const c = cv.control;
  if (c.type === 'toggle') return `<input type="checkbox" ${attrs} ${value ? 'checked' : ''}>`;
  // A choice from a list: stored as its 1-based number (Aphelios' weapon order).
  if (Array.isArray(c.options)) return `<select ${attrs}>${c.options.map((name, i) => `<option value="${i + 1}" ${Number(value ?? c.default) === i + 1 ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>`;
  const max = Number.isFinite(cv.max) ? cv.max : null;
  return stepper(attrs, value ?? 0, { min: 0, max, step: typeof c.step === 'number' ? c.step : 1 })
    + (max !== null ? `<span class="muted small of">/ ${num(max)}</span>` : '');
}
function inputsPanel(i, list, state) {
  if (!list.length) return '';
  const bySrc = Map.groupBy(list, (c) => c.source);
  return `<div class="inputs">${[...bySrc].map(([src, l]) => `<div class="ctl"><div class="src">${esc(l[0].sourceName)}</div>${l.map((cv) =>
    `<label><span>${esc(cv.control.label)}</span><span>${controlInput(cv, state[src]?.[cv.control.id], `data-act="input" data-src="${src}" data-id="${cv.control.id}" data-key="${i}:in:${src}:${cv.control.id}"${Number.isFinite(cv.max) ? ` data-max="${cv.max}"` : ''}`)}</span></label>`).join('')}</div>`).join('')}</div>`;
}
/** A charge set to its max transforms the item (Archangel's Staff into Seraph's Embrace) in every slot it is in. */
function transformAtMax(col, src, id, value, max) {
  const t = cards.get(src)?.transform;
  if (!t || t.control !== id || !Number.isFinite(max) || value < max - 1e-9) return;
  const from = Number(src.split(':')[1]);
  col.items = col.items.map((x) => (x === from ? t.into : x));
  delete col.inputs[src];
}

// ------------------------------------------------------------------ render
export function renderSetup(i, col, comp) {
  const ch = comp?.ch;
  const head = `<div class="card">
    <button class="champbtn" data-act="champion" title="Pick a champion">
      ${ch ? `<img class="icon big" src="${IMG}/champion-icons/${ch.id}.png" alt=""><span><b>${esc(ch.name)}</b><span class="muted small">${KITS[ch.alias] ? 'combat kit' : 'no combat kit: basic attacks and actives only'} · click to change</span></span>`
    : '<span class="icon big empty"></span><span><b>Pick a champion</b></span>'}
    </button>
    ${ch ? championBody(i, col, ch, comp) : '<p class="muted">Pick a champion to start.</p>'}
    ${comp ? inputsPanel(i, comp.game.filter((c) => c.source.startsWith('champion:')), comp.state) : ''}
  </div>`;
  if (!ch) return head;
  const icons = runeIds(col).map(id => `<img alt="${esc(runes.perks[id]?.name ?? '')}" src="${IMG}/perks/${id}.png">`).join('');
  return head + itemsCard(i, col, comp) +
    `<details class="fold" data-panel="runes"><summary>Runes <span class="mini">${icons || 'Choose runes'}</span></summary>${runesCard(i, col, comp)}</details>`
    + summonersCard(i, col)
    + `<details class="fold" data-panel="misc"><summary>Buffs & objectives <span class="muted">Minute ${Number(col.misc.minute)}</span></summary>${miscCard(i, col)}</details>`;
}

function championBody(i, col, ch, comp) {
  const lvlMax = maxLevel(col);
  const probs = rankProblems(col);
  const ranks = SLOTS.map((k) => {
    const ab = ch.spells[k];
    const name = ab?.spells?.[ab.root]?.name ?? '';
    const bad = (col.ranks[k] ?? 0) > maxRank(k, col.level, col.champion);
    return `<div class="rank${bad ? ' bad' : ''}">
      <span class="ab" data-tip="spell:${i}:${k}"><img src="${IMG}/abilities/${ch.alias}_${k}.png" alt="" onerror="this.remove()"><b>${k}</b></span>
      ${stepper(`data-act="rank" data-slot="${k}" data-key="${i}:rank:${k}" aria-label="${esc(name)} rank"`, col.ranks[k] ?? 0, { min: 0, max: maxRank(k, col.level, col.champion) })}</div>`;
  }).join('');
  return `
    <div class="row">
      <span>Level</span>${stepper(`data-act="level" data-key="${i}:level"`, col.level, { min: 1, max: lvlMax })}
      <span class="muted small">1–${lvlMax}</span>
      ${(comp?.res?.levelUps ?? []).map((u) => `<span class="tag" title="${esc(u.name)} gives a level (stats at level ${comp.res.sheet.level}; ability ranks still follow your level)">+1 ${esc(u.name)}</span>`).join('')}
      <label class="small"><input type="checkbox" data-act="autoRanks" ${col.autoRanks ? 'checked' : ''}> auto ranks</label>
    </div>
    <div class="row ranks">${ranks}</div>
    ${probs.map((p) => `<div class="warn small">${esc(p)}</div>`).join('')}
    <div class="row">
      <label>Role <select data-act="role" data-key="${i}:role"><option value="">—</option>${ROLES.map((r) => `<option value="${r}" ${col.role === r ? 'selected' : ''}>${r[0].toUpperCase() + r.slice(1)}</option>`).join('')}</select></label>
      <label class="small"><input type="checkbox" data-act="quest" ${col.quest ? 'checked' : ''} ${col.role ? '' : 'disabled'}> role quest completed</label>
    </div>
    ${col.quest && col.role ? `<div class="muted small">${QUEST_TEXT[col.role]}</div>` : ''}`;
}
const QUEST_TEXT = {
  top: 'Top quest: level cap 20.',
  jungle: 'Jungle quest: the companion fully grown (Scorchclaw\'s Slash, Mosstomper\'s Courage) and Primal Smite.',
  mid: 'Mid quest: +8% bonus AD and AP; tier 2 boots become tier 3.',
  bot: 'Bot quest: a 7th slot, for boots only (boots move there).',
  support: 'Support quest: nothing that changes the sheet.',
};

function itemsCard(i, col, comp) {
  const bootsSlot = col.quest && col.role === 'bot';
  const slots = col.items.slice(0, 6).map((id, s) => slotBtn(s, id)).join('') + (bootsSlot ? `<span class="sep"></span>${slotBtn(6, col.items[6], true)}` : '');
  const gold = itemIds(col).reduce((s, id) => s + (items[id]?.price.total ?? 0), 0);
  return `<div class="card"><h2>Items <span class="muted small">${gold} g</span></h2>
    <div class="slots">${slots}</div>
    ${inputsPanel(i, comp.game.filter((c) => c.source.startsWith('item:') && !isMiscItem(c.source)), comp.state)}
  </div>`;
}
const isMiscItem = (src) => ['item:2138', 'item:2139', 'item:2140', 'item:2152'].includes(src);
function slotBtn(s, id, boots = false) {
  const missing = id && effectMissing(id);
  return `<button class="slot${boots ? ' boots' : ''}" aria-label="Slot ${s + 1} · ${esc(items[id]?.name ?? 'Empty')}" data-act="slot" data-slot="${s}" ${id ? `data-tip="item:${id}"` : `title="${boots ? 'boots slot' : 'empty slot'}"`}>${id ? `<img src="${IMG}/items/${id}.png" alt="">${missing ? '<i class="nocard"></i>' : ''}` : boots ? '👢' : '+'}</button>`;
}

function perkBtn(kind, id, row, on, key = false) {
  const pk = runes.perks[id];
  return `<button class="perk${on ? ' on' : ''}${key ? ' key' : ''}" data-act="rune" data-kind="${kind}" data-id="${id}" data-row="${row}" data-tip="rune:${id}" aria-label="${esc(pk?.name ?? id)}"><img src="${IMG}/perks/${id}.png" alt=""></button>`;
}
function runesCard(i, col, comp) {
  const p = styleOf(col.primary);
  const sec = styleOf(col.secondary);
  const treeBtns = (kind, cur, skip) => `<div class="tree">${styles.filter((s) => s.id !== skip).map((s) =>
    `<button class="${s.id === cur ? 'on' : ''}" data-act="rune" data-kind="${kind}" data-id="${s.id}" title="${s.name}"><img class="icon" src="${IMG}/perkstyles/${s.id}.png" alt="${s.name}"></button>`).join('')}</div>`;
  return `<div class="card"><h2>Runes</h2>
    <div class="runes">
      <div>${treeBtns('primary', col.primary)}
        <div class="perkrow">${p.slots[0].perks.map((id) => perkBtn('perk', id, 0, col.perks[0] === id, true)).join('')}</div>
        ${regularRows(p).map((sl, r) => `<div class="perkrow">${sl.perks.map((id) => perkBtn('perk', id, r + 1, col.perks[r + 1] === id)).join('')}</div>`).join('')}
      </div>
      <div>${treeBtns('secondary', col.secondary, col.primary)}
        ${regularRows(sec).map((sl, r) => `<div class="perkrow">${sl.perks.map((id) => perkBtn('sec', id, r, col.secondaryPerks.some((x) => x.id === id))).join('')}</div>`).join('')}
        <div class="shards">${shardRows().map((sl, r) => `<div class="perkrow">${sl.perks.map((id) => perkBtn('shard', id, r, col.shards[r] === id)).join('')}</div>`).join('')}</div>
      </div>
    </div>
    ${inputsPanel(i, comp.game.filter((c) => c.source.startsWith('rune:')), comp.state)}
  </div>`;
}

function summonersCard(i, col) {
  const sel = (s) => `<select data-act="summoner" data-i="${s}" data-key="${i}:sum:${s}"><option value="0">—</option>${SR_SUMMONERS.map((sp) =>
    `<option value="${sp.id}" ${col.summoners[s] === sp.id ? 'selected' : ''}>${esc(sp.name)}</option>`).join('')}</select>`;
  const icon = (id) => (id ? `<img class="icon" src="${IMG}/summoner-spells/${id}.png" alt="" data-tip="summoner:${id}">` : '<span class="icon empty"></span>');
  const book = runeIds(col).includes(SPELLBOOK);
  const extra = book ? `<div class="small muted">Unsealed Spellbook: extra unique summoners (values only, no effect in the fight)</div>
    <div class="row wrap">${Object.values(summoners).filter((sp) => !col.summoners.includes(sp.id)).map((sp) =>
      `<label class="small chiplabel" data-tip="summoner:${sp.id}"><input type="checkbox" data-act="spellbook" data-id="${sp.id}" ${col.spellbook.includes(sp.id) ? 'checked' : ''}><img class="icon tiny" src="${IMG}/summoner-spells/${sp.id}.png" alt="">${esc(sp.name)}</label>`).join('')}</div>` : '';
  return `<div class="card"><h2>Summoner spells</h2>
    <div class="row">${icon(col.summoners[0])}${sel(0)}${icon(col.summoners[1])}${sel(1)}</div>${extra}</div>`;
}

const DRAGONS = ['infernal', 'mountain', 'ocean', 'cloud', 'hextech', 'chemtech'];
function miscCard(i, col) {
  const m = col.misc;
  const dr = col.inputs['misc:dragons'] ?? {};
  const total = DRAGONS.reduce((s, d) => s + (dr[d] ?? 0), 0);
  const soul = DRAGONS.find((d) => dr[d + 'Soul']) ?? '';
  const chk = (k, label) => `<label class="small"><input type="checkbox" data-act="misc" data-misc="${k}" ${m[k] ? 'checked' : ''}> ${label}</label>`;
  const tonic = runeIds(col).includes(TRIPLE_TONIC);
  return `<div class="card"><h2>Misc</h2>
    <div class="row"><span>Game minute</span>${stepper(`data-act="misc" data-misc="minute" data-key="${i}:minute"`, m.minute, { min: 0, max: 90 })}</div>
    <div class="row wrap">${chk('red', 'Red buff')}${chk('blue', 'Blue buff')}${chk('baron', 'Hand of Baron')}${chk('elder', 'Aspect of the Dragon (Elder)')}</div>
    <div class="small muted">Dragons (${total} / 4)</div>
    <div class="dragons">${DRAGONS.map((d) => `<div class="small"><span>${d[0].toUpperCase() + d.slice(1)}</span>${stepper(`data-act="dragon" data-id="${d}" data-key="${i}:dragon:${d}"`, dr[d] ?? 0, { min: 0, max: 4 - total + (dr[d] ?? 0) })}</div>`).join('')}</div>
    <div class="row"><label class="small">Soul <select data-act="soul" data-key="${i}:soul"><option value="">none</option>${DRAGONS.map((d) => `<option value="${d}" ${soul === d ? 'selected' : ''}>${d[0].toUpperCase() + d.slice(1)}</option>`).join('')}</select></label>
      ${soul === 'chemtech' ? `<label class="small"><input type="checkbox" data-act="dragonFlag" data-id="lowHp" ${dr.lowHp ? 'checked' : ''}> below 50% HP</label>` : ''}</div>
    <div class="row"><label class="small">Elixir <select data-act="misc" data-misc="elixir" data-key="${i}:elixir"><option value="0">none</option>${ELIXIRS.map((id) => `<option value="${id}" ${m.elixir === id ? 'selected' : ''}>${esc(items[id].name)}</option>`).join('')}</select></label>
      ${tonic ? chk('force', 'Elixir of Force (Triple Tonic)') : ''}</div>
    <div class="row small"><span>Infernal Cinders</span>${stepper(`data-act="input" data-src="misc:cinders" data-id="cinders" data-key="${i}:cinders"`, col.inputs['misc:cinders']?.cinders ?? 0, { min: 0 })}</div>
  </div>`;
}

// ------------------------------------------------------------------ events
/** Applies a setup event to the column. Returns true when the state changed. `rerender` is for async changes (picker). */
export function handleSetup(e, col, rerender, colIndex) {
  const el = e.target.closest('[data-act]');
  if (!el) return false;
  const act = el.dataset.act;
  const val = el.type === 'checkbox' ? el.checked : el.value;
  const n = Number(val);
  const clicks = ['slot', 'rune', 'champion'];
  if (e.type === 'click' && !clicks.includes(act)) return false;
  if (e.type !== 'click' && clicks.includes(act)) return false;
  switch (act) {
    case 'champion':
      openChampionPicker({
        colName: COL_NAMES[colIndex], current: col.champion,
        onPick: (alias) => {
          if (alias !== col.champion) Object.assign(col, { champion: alias, inputs: {}, prestackValues: {}, priority: null, attackMode: null, burst: null, rotation: [], combatStart: null });
          rerender(true);
        },
      });
      return false;
    case 'level':
      if (!Number.isFinite(n) || n < 1) return false;
      col.level = Math.min(Math.round(n), maxLevel(col));
      break;
    case 'autoRanks':
      col.autoRanks = val;
      break;
    case 'rank':
      col.ranks[el.dataset.slot] = Math.max(0, Math.min(Math.round(n) || 0, maxRank(el.dataset.slot, 18, col.champion)));
      col.autoRanks = false;
      break;
    case 'role':
      col.role = val || null;
      if (!col.role) col.quest = false;
      questBoots(col);
      break;
    case 'quest':
      col.quest = val;
      questBoots(col);
      break;
    case 'slot':
      openPicker({
        colName: COL_NAMES[colIndex], col: colIndex,
        slot: Number(el.dataset.slot), bootsOnly: el.dataset.slot === '6', t3Boots: col.quest && col.role === 'mid',
        noBoots: col.quest && col.role === 'bot' && el.dataset.slot !== '6',
        onPick: (id) => {
          col.items[Number(el.dataset.slot)] = id;
          questBoots(col);
          // an item that transforms starts uncharged: a stored charge at max would transform it at once
          if (cards.get(`item:${id}`)?.transform) delete col.inputs[`item:${id}`];
          rerender();
        },
      });
      return false;
    case 'rune':
      clickRune(col, el.dataset.kind, Number(el.dataset.id), Number(el.dataset.row));
      break;
    case 'summoner': {
      const s = Number(el.dataset.i);
      if (n && col.summoners[1 - s] === n) col.summoners[1 - s] = col.summoners[s];
      col.summoners[s] = n;
      col.spellbook = col.spellbook.filter((id) => !col.summoners.includes(id));
      break;
    }
    case 'spellbook': {
      const id = Number(el.dataset.id);
      col.spellbook = val ? [...col.spellbook, id] : col.spellbook.filter((x) => x !== id);
      break;
    }
    case 'input':
      (col.inputs[el.dataset.src] ??= {})[el.dataset.id] = el.type === 'checkbox' ? val : Math.max(0, n || 0);
      transformAtMax(col, el.dataset.src, el.dataset.id, n, Number(el.dataset.max));
      break;
    case 'misc':
      col.misc[el.dataset.misc] = el.type === 'checkbox' ? val : Math.max(0, n || 0);
      break;
    case 'dragon': {
      const dr = (col.inputs['misc:dragons'] ??= {});
      const others = DRAGONS.filter((d) => d !== el.dataset.id).reduce((s, d) => s + (dr[d] ?? 0), 0);
      dr[el.dataset.id] = Math.max(0, Math.min(Math.round(n) || 0, 4 - others));
      break;
    }
    case 'soul': {
      const dr = (col.inputs['misc:dragons'] ??= {});
      for (const d of DRAGONS) dr[d + 'Soul'] = d === val;
      if (val !== 'chemtech') dr.lowHp = false;
      break;
    }
    case 'dragonFlag':
      (col.inputs['misc:dragons'] ??= {})[el.dataset.id] = val;
      break;
    default:
      return false;
  }
  if (col.autoRanks) col.ranks = autoRanks(col);
  if (col.level > maxLevel(col)) col.level = maxLevel(col);
  return true;
}

function clickRune(col, kind, v, row) {
  if (kind === 'primary' && v !== col.primary) {
    col.primary = v;
    col.perks = [null, null, null, null];
    if (col.secondary === v) { col.secondary = styles.find((s) => s.id !== v).id; col.secondaryPerks = []; }
  }
  if (kind === 'secondary' && v !== col.secondary) { col.secondary = v; col.secondaryPerks = []; }
  if (kind === 'perk') col.perks[row] = col.perks[row] === v ? null : v;
  if (kind === 'sec') {
    const rest = col.secondaryPerks.filter((p) => p.row !== row);
    col.secondaryPerks = col.secondaryPerks.some((p) => p.id === v) ? rest : [...rest, { row, id: v }].slice(-2);
  }
  if (kind === 'shard') col.shards[row] = col.shards[row] === v ? null : v;
  if (!runeIds(col).includes(SPELLBOOK)) col.spellbook = [];
  if (!runeIds(col).includes(TRIPLE_TONIC)) col.misc.force = false;
}
