// App: two setups (A, B) side by side and the damage section under them (docs/UI_PLAN.md).
// All the math lives in the engine (engine/src); the page modules only pass values in and show results:
//   state.js    page state, localStorage, link
//   model.js    game data and engine glue
//   setup.js    column setup (champion ... Misc)
//   sheet.js    stats, effect values, abilities
//   fight.js    damage section; rotation.js custom input, timeline, tables
//   picker.js   item picker; tooltip.js tooltip markup

import { autoRanks, computeColumn, data, preload, runesFromIds } from './model.js';
import { emptyColumn, emptyState, linkFor, loadState, saveState } from './state.js';
import { COL_NAMES, handleSetup, renderSetup } from './setup.js';
import { setTipProvider } from './ui.js';
import { tipHtml } from './tips.js';
import { handleSheet, renderSheet } from './sheet.js';
import { handleFightBar, handleFightColumn, renderComparison, renderFightBar, renderFightInput, renderFightResults, runFight, survivalFor, wirePriorityDrag } from './fight.js';
import { resetHistory, rotationKey, wireDrag } from './rotation.js';
import { optimizer } from './optimizer.js';
import { lane } from './lane.js';

const $ = (id) => document.getElementById(id);
const NAMES = ['A', 'B'];

setTipProvider((tip, el) => tipHtml(tip, el, S, comps));
let S = loadState(runesFromIds);
const comps = [null, null];
let results = [null, null];
let activeCol = 0;
const syncOptimizer = optimizer($('optimizer'), (i, patch) => {
  rememberBuild();
  Object.assign(S.cols[i], patch);
  update({ setup: [i] });
  flash('Applied to build ' + NAMES[i] + ' · Undo available');
}, (patch) => {
  Object.assign(S, patch);
  update();
});
const syncLane = lane($('lane'), () => saveState(S));

// ------------------------------------------------------------------ rendering helpers
/** Re-rendering replaces the elements: keep the focused field (and its caret) and which <details> are open. */
function preserving(root, fn) {
  const a = document.activeElement;
  const key = root.contains(a) ? a?.dataset?.key : null;
  let sel = null;
  // number fields have no caret position (null; some browsers throw): they are kept whole below
  try { sel = key && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null; } catch { sel = null; }
  const detailKey = (d) => d.dataset.panel || (d.closest('[data-col]')?.dataset.col ?? '') + (d.querySelector('summary')?.textContent ?? '').replace(/[\d.,+%\-−()/]+/g, '').trim().slice(0, 50);
  const open = new Map([...root.querySelectorAll('details')].map((d) => [detailKey(d), d.open]));
  fn();
  for (const d of root.querySelectorAll('details')) if (open.has(detailKey(d))) d.open = open.get(detailKey(d));
  if (key) {
    const el = root.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el && !sel && el.tagName === 'INPUT' && el.type === a.type && el.value === a.value) {
      // number fields hide their caret: put the field being typed in back, so the caret stays where it was ("3500", not "53")
      el.replaceWith(a);
      a.focus();
    } else if (el) {
      el.focus();
      try { if (sel) el.setSelectionRange(...sel); } catch { /* number inputs have no selection */ }
    }
  }
}

function renderColumn(i) {
  const col = S.cols[i];
  const comp = comps[i];
  const root = $(`col${i}`);
  preserving(root, () => {
    root.innerHTML = `<div class="colbar"><b class="colname">${COL_NAMES[i]}</b>${comp ? `<span class="colchamp">${comp.ch.name} · lvl ${col.level}</span>` : ''}<span class="spacer"></span>
        <button data-bar="clearAll">Clear all</button><button data-bar="clearItems">Clear items</button><button data-bar="clearRunes">Clear runes</button>
        <button data-bar="copy">Copy from ${NAMES[1 - i]}</button></div>
      <div class="colbody"><div class="setup">${renderSetup(i, col, comp)}</div><div class="sheet">${renderSheet(i, col, comp)}</div></div>`;
  });
}

function renderFight() {
  const root = $('fight');
  preserving(root, () => {
    const cols = (fn) => `<div class="fightcols">${[0, 1].map((i) => fn(i, S.cols[i], S, comps[i], results[i])).join('')}</div>`;
    const axisEnd = Math.max(0, ...results.map(r => r?.error || !r ? 0 : Math.max(r.measurementStart + r.duration, r.damages.at(-1)?.t ?? 0, ...r.spans.map(s => s.busyEnd)))) + 0.15;
    root.innerHTML = cols(renderFightInput) + '<div id="results">' + renderComparison(results, S)
      + cols((...args) => renderFightResults(...args, axisEnd)) + '</div>';
  });
}

function status(pending = false) {
  const format = (v) => Math.round(v).toLocaleString('en-US');
  const survival = S.view === 'survival' || S.view === 'healing';
  const type = S.survType ?? 'physical';
  const unit = survival ? `${type} DPS survived` : S.mode === 'sustained' ? 'DPS' : 'dmg';
  const entries = results.map(r => {
    if (!r || r.error || r.pendingStart) return null;
    if (!survival) return { value: S.mode === 'sustained' ? r.dps : r.totalDamage, duration: r.duration };
    const x = r.survival?.rows?.find(x => x.type === type);
    return x && { value: x.max, duration: r.survival.window, capped: x.capped, noHits: x.noHits };
  });
  const comparable = entries.every(e => e?.value != null && !e.capped);
  const delta = !pending && comparable ? entries[1].value - entries[0].value : null;
  $('status').innerHTML = comps.map((c, i) => {
    const r = results[i], entry = entries[i];
    const value = pending ? '…' : !entry ? '—' : entry.noHits ? 'No hits' :
      `${entry.capped ? '≥ ' : ''}${format(entry.value)} ${unit} <small>${(Math.round(entry.duration * 100) / 100).toFixed(2)}s</small>`;
    const warning = !pending && (r?.error || r?.warnings?.length || r?.survival?.error);
    return `<button data-jump="results"><span class="badge ${i ? 'b' : 'a'}">${NAMES[i]}</span>${c?.ch.name ?? ''} <strong>${value}</strong>${warning ? ' <span class="warn">⚠</span>' : ''}</button>`;
  }).join('') + (delta === null ? '' : `<small title="Build B minus Build A">Δ ${delta > 0 ? '+' : ''}${format(delta)}</small>`);
}
document.querySelector('header').addEventListener('click', e => {
  const id = e.target.closest('[data-jump]')?.dataset.jump;
  if (id) $(id)?.scrollIntoView({ block: 'start' });
});

// ------------------------------------------------------------------ update loop
let fightTimer = 0;
let fightRun = 0;
/** Lets the browser handle clicks and paint between the heavy steps. */
const breathe = () => new Promise((r) => setTimeout(r, 0));
function update({ setup = [0, 1] } = {}) {
  const version = data.meta.version;
  if (S.dataVersion && S.dataVersion !== version) flash(`Recalculated on ${version}. Saved on ${S.dataVersion}.`);
  S.dataVersion = version;
  document.querySelector('header h1').title = version;
  saveState(S);
  for (const i of setup) {
    if (S.cols[i].autoRanks) S.cols[i].ranks = autoRanks(S.cols[i]);
    try {
      comps[i] = computeColumn(S.cols[i], S.target);
    } catch (e) {
      comps[i] = null;
      console.error(e);
    }
    renderColumn(i);
  }
  syncOptimizer(S);
  syncLane(S);
  status(true);
  preserving($('settings'), () => { $('settings').innerHTML = renderFightBar(S, comps); });
  // fights are heavier (marginal values = one run per item and rune; survivability: dozens of runs): after the setup
  // is on screen, one step at a time; a newer change drops the old work, and the old results stay dimmed meanwhile
  clearTimeout(fightTimer);
  const run = ++fightRun;
  $('fight').classList.add('stale');
  fightTimer = setTimeout(async () => {
    const next = [null, null];
    const steps = [0, 1].map((i) => () => (next[i] = runFight(S.cols[i], S, comps[i], { survival: false })))
      .concat([0, 1].map((i) => () => survivalFor(next[i], S.cols[i], S, comps[i])));
    for (const step of steps) {
      step();
      await breathe();
      if (run !== fightRun) return;
    }
    results = next;
    for (const [i, r] of results.entries()) {
      const field = $('settings').querySelector(`[data-range="${i}"]`);
      if (field && r?.movement) field.textContent = NAMES[i] + ' ' + Math.round(r.movement.initial);
    }
    renderFight();
    status();
    $('fight').classList.remove('stale');
  }, 60);
}
window.addEventListener('lol:changed', () => update());
// a link pasted into the address bar of the open page changes only the hash
window.addEventListener('hashchange', async () => {
  if (!location.hash.startsWith('#s=')) return;
  rememberBuild();
  resetHistory(0);
  resetHistory(1);
  S = loadState(runesFromIds);
  await Promise.all(S.cols.map((c) => preload(c.champion)));
  update();
});

// ------------------------------------------------------------------ events: columns
for (const i of [0, 1]) {
  const root = $(`col${i}`);
  const onEvent = async (e) => {
    const bar = e.type === 'click' && e.target.closest('[data-bar]')?.dataset.bar;
    if (bar) return columnBar(i, bar);
    const before = S.cols[i].champion;
    const rerender = async () => { if (before !== S.cols[i].champion) resetHistory(i); await preload(S.cols[i].champion); update({ setup: [i] }); };
    const changed = handleSetup(e, S.cols[i], rerender, i) || handleSheet(e, i, S.cols[i]);
    if (!changed) return;
    if (S.cols[i].champion !== before) await preload(S.cols[i].champion);
    update({ setup: [i] });
  };
  root.addEventListener('click', onEvent);
  root.addEventListener('input', onEvent);
}

let previous;
function rememberBuild() {
  previous = structuredClone(S);
  $('undoBuild').hidden = false;
}
$('undoBuild').onclick = () => {
  if (!previous) return;
  S = previous;
  previous = null;
  $('undoBuild').hidden = true;
  resetHistory(0);
  resetHistory(1);
  update();
};
function columnBar(i, act) {
  rememberBuild();
  if (act === 'copy' || act === 'clearAll') resetHistory(i);
  const col = S.cols[i];
  if (act === 'clearAll') S.cols[i] = emptyColumn();
  if (act === 'clearItems') col.items = col.items.map(() => 0);
  if (act === 'clearRunes') Object.assign(col, { primary: 8000, perks: [null, null, null, null], secondary: 8100, secondaryPerks: [], shards: [null, null, null], spellbook: [] });
  if (act === 'copy') S.cols[i] = structuredClone(S.cols[1 - i]);
  update({ setup: [i] });
}

// ------------------------------------------------------------------ events: damage section
const fightRoot = $('fight');
const onFight = (e) => {
  const fc = e.target.closest('[data-col]');
  let changed;
  if (fc) {
    activeCol = Number(fc.dataset.col);
    changed = handleFightColumn(e, activeCol, S.cols[activeCol], S);
  } else changed = handleFightBar(e, S);
  // target changes move %HP effect values in both columns
  if (changed) update({ setup: fc ? [activeCol] : e.target.closest('[data-act="target"]') ? [0, 1] : [] });
};
$('settings').addEventListener('click', onFight);
$('settings').addEventListener('input', e => {
  // Leave the field empty while replacing its contents. Restore the last value on blur.
  if (e.target.type !== 'number' || e.target.value !== '') onFight(e);
});
$('settings').addEventListener('focusout', e => {
  if (e.target.type === 'number' && e.target.value === '') e.target.value = e.target.defaultValue;
});
fightRoot.addEventListener('click', onFight);
fightRoot.addEventListener('input', onFight);
fightRoot.addEventListener('change', onFight);
wireDrag(fightRoot, (i) => S.cols[i], () => update({ setup: [] }));
wirePriorityDrag(fightRoot, (i) => S.cols[i], () => update({ setup: [] }));

// keyboard shortcuts of the custom input (Q, W, E, R, A) for the column last used
document.addEventListener('keydown', (e) => {
  if (S.mode !== 'custom' || e.ctrlKey || e.metaKey) return;
  if (e.target.closest('input, select, textarea') || !$('picker').hidden || !$('champPicker').hidden) return;
  const col = S.cols[activeCol];
  if (!col.champion) return;
  if (rotationKey(e, activeCol, col)) {
    e.preventDefault();
    update({ setup: [] });
  }
});

// ------------------------------------------------------------------ header
$('copyLink').onclick = async () => {
  const url = linkFor(S);
  try {
    await navigator.clipboard.writeText(url);
    flash('Link copied: it opens both setups, the target and the mode.');
  } catch {
    // no clipboard access: show the link to copy by hand
    const el = $('flash');
    el.innerHTML = 'Copy this link: <input readonly size="40">';
    el.querySelector('input').value = url;
    el.hidden = false;
    el.querySelector('input').select();
    clearTimeout(flash.t);
    flash.t = setTimeout(() => (el.hidden = true), 15000);
  }
};
$('clearBuild').onclick = () => {
  rememberBuild();
  resetHistory(0);
  resetHistory(1);
  S = emptyState();
  update();
};
window.addEventListener('lol:flash', (e) => flash(e.detail));
function flash(msg) {
  const el = $('flash');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (el.hidden = true), 4000);
}

// ------------------------------------------------------------------ start
await Promise.all(S.cols.map((c) => preload(c.champion)));
update();
